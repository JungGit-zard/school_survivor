// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstancedBufferGeometry, ShaderMaterial } from 'three'

const fiberMock = vi.hoisted(() => ({
  frames: [],
  size: { width: 390, height: 844 },
}))

vi.mock('@react-three/fiber', () => ({
  useThree: (selector) => selector({
    size: fiberMock.size,
    get: () => ({ size: fiberMock.size }),
  }),
  useFrame: (callback) => {
    fiberMock.frames.push(callback)
  },
}))

const {
  default: TitleSnow,
  createTitleSnow,
  drawSnowflakeAtlas,
  titleSnowCount,
  TITLE_SNOW_COUNT_PHONE,
  TITLE_SNOW_COUNT_REDUCED,
  TITLE_SNOW_COUNT_WIDE,
} = await import('./TitleSnow.jsx')

const noCanvas = () => null

describe('title snow (2026-11-24, spinning six-armed crystals)', () => {
  afterEach(() => {
    fiberMock.frames = []
    fiberMock.size = { width: 390, height: 844 }
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('keeps phone flake count in the 60-120 budget and fewer for reduced motion', () => {
    expect(titleSnowCount({ width: 390, height: 844 })).toBe(TITLE_SNOW_COUNT_PHONE)
    expect(titleSnowCount({ width: 1280, height: 800 })).toBe(TITLE_SNOW_COUNT_WIDE)
    expect(titleSnowCount({ width: 390, height: 844, reducedMotion: true })).toBe(TITLE_SNOW_COUNT_REDUCED)
    for (const count of [TITLE_SNOW_COUNT_PHONE, TITLE_SNOW_COUNT_WIDE]) {
      expect(count).toBeGreaterThanOrEqual(60)
      expect(count).toBeLessThanOrEqual(120)
    }
    expect(TITLE_SNOW_COUNT_REDUCED).toBeLessThan(TITLE_SNOW_COUNT_PHONE)
  })

  it('builds a single instanced mesh (one draw call) with per-flake motion attributes', () => {
    const snow = createTitleSnow({ count: 80, createCanvas: noCanvas })
    expect(snow.geometry).toBeInstanceOf(InstancedBufferGeometry)
    expect(snow.geometry.instanceCount).toBe(80)
    expect(snow.geometry.getAttribute('aSeed').count).toBe(80)
    expect(snow.geometry.getAttribute('aMotion').count).toBe(80)
    expect(snow.geometry.getAttribute('aSway').count).toBe(80)
    expect(snow.material).toBeInstanceOf(ShaderMaterial)
    expect(snow.material.transparent).toBe(true)
    expect(snow.material.depthWrite).toBe(false)
    expect(snow.mesh.frustumCulled).toBe(false)
    // 결정 종류 4가지, 크기·속도·자전이 제각각이다.
    const seed = snow.geometry.getAttribute('aSeed').array
    const motion = snow.geometry.getAttribute('aMotion').array
    const variants = new Set()
    const sizes = new Set()
    let clockwise = 0
    for (let i = 0; i < 80; i += 1) {
      variants.add(seed[i * 4 + 3])
      sizes.add(Math.round(motion[i * 4 + 1]))
      if (motion[i * 4 + 2] < 0) clockwise += 1
      expect(Math.abs(motion[i * 4 + 2])).toBeGreaterThan(0)
    }
    expect(variants.size).toBe(4)
    expect(sizes.size).toBeGreaterThan(8)
    expect(clockwise).toBeGreaterThan(0)
    expect(clockwise).toBeLessThan(80)
    snow.dispose()
  })

  // 2026-12-02 Terry "눈송이는 모두 정면을 보며 떨어진다"
  it('keeps every flake facing the viewer: screen-plane spin only, no tilt squash or flip', () => {
    const snow = createTitleSnow({ count: 10, createCanvas: noCanvas })
    const vs = snow.material.vertexShader
    expect(vs).not.toMatch(/tilt/)
    // 한 축만 줄이는 스케일(납작해짐/뒤집힘)이 없다.
    expect(vs).not.toMatch(/p\.[xy]\s*\*=/)
    // 클립 공간에 바로 그리는 사각형(카메라를 늘 정면으로 본다)이고 깊이 z는 0이다.
    expect(vs).toMatch(/gl_Position = vec4\(x \+ p\.x \* toNdc\.x, y \+ p\.y \* toNdc\.y, 0\.0, 1\.0\)/)
    expect(vs).toMatch(/rotate2\(position\.xy \* sizePx, phase \+ uTime \* aMotion\.z\)/)
    snow.dispose()
  })

  it('drives motion through one time uniform and disposes every GPU resource', () => {
    const snow = createTitleSnow({ count: 10, createCanvas: noCanvas })
    snow.setTime(12.5)
    snow.setViewport(390, 844)
    expect(snow.material.uniforms.uTime.value).toBe(12.5)
    expect(snow.material.uniforms.uViewport.value.toArray()).toEqual([390, 844])
    const spies = [
      vi.spyOn(snow.geometry, 'dispose'),
      vi.spyOn(snow.material, 'dispose'),
      vi.spyOn(snow.texture, 'dispose'),
    ]
    snow.dispose()
    spies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1))
  })

  it('draws the crystal atlas on a 2D canvas when one is available', () => {
    const calls = { stroke: 0, rotate: 0 }
    const ctx = new Proxy({}, {
      get: (target, key) => {
        if (key in target) return target[key]
        if (key === 'stroke') return () => { calls.stroke += 1 }
        if (key === 'rotate') return () => { calls.rotate += 1 }
        return () => {}
      },
      set: (target, key, value) => { target[key] = value; return true },
    })
    const canvas = { getContext: () => ctx }
    expect(drawSnowflakeAtlas(canvas)).toBe(true)
    expect(canvas.width).toBe(256)
    expect(canvas.height).toBe(256)
    // 결정 4종 × (외곽선 + 흰 선) = 8번 긋고, 6갈래라 종류마다 회전이 6의 배수만큼 일어난다.
    expect(calls.stroke).toBe(8)
    expect(calls.rotate % 6).toBe(0)
    expect(calls.rotate).toBeGreaterThanOrEqual(48)
    expect(drawSnowflakeAtlas({ getContext: () => null })).toBe(false)
  })

  async function mountSnow(props) {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    // react-dom은 R3F의 <primitive> 태그를 모른다는 경고만 낸다 — 이 테스트에선 무시.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const disposeSpy = vi.spyOn(ShaderMaterial.prototype, 'dispose')
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => {
      root.render(<TitleSnow {...props} />)
    })
    return { container, root, disposeSpy }
  }

  it('mounts as one primitive, animates only via useFrame, and disposes on unmount', async () => {
    const { container, root, disposeSpy } = await mountSnow({})
    expect(container.querySelectorAll('primitive')).toHaveLength(1)
    expect(fiberMock.frames.length).toBeGreaterThan(0)
    fiberMock.frames.at(-1)({ clock: { elapsedTime: 3.25 } })
    expect(disposeSpy).not.toHaveBeenCalled()
    act(() => root.unmount())
    expect(disposeSpy).toHaveBeenCalledTimes(1)
    const material = disposeSpy.mock.contexts[0]
    expect(material.uniforms.uTime.value).toBe(3.25)
    expect(material.uniforms.uViewport.value.toArray()).toEqual([390, 844])
    expect(container.querySelector('primitive')).toBeNull()
  })

  it('keeps flakes still when reduced motion is on', async () => {
    const { root, disposeSpy } = await mountSnow({ reducedMotion: true })
    fiberMock.frames.at(-1)({ clock: { elapsedTime: 9 } })
    act(() => root.unmount())
    const material = disposeSpy.mock.contexts[0]
    expect(material.uniforms.uTime.value).toBe(0)
  })
})

// 2026-12-05 graphics audit: gameplay snow only — half size, slightly translucent, masked behind every
// toon-stencil (characters/props) pixel, darker edge + blue tint. The title snow must stay exactly as is.
describe('gameplay snow variant (2026-12-05 audit)', () => {
  it('leaves the title snow untouched: same sizes, opaque, no stencil, no define, title name', () => {
    const title = createTitleSnow({ count: 80, createCanvas: noCanvas })
    const again = createTitleSnow({ count: 80, createCanvas: noCanvas, gameplay: false })
    expect(Array.from(again.geometry.getAttribute('aMotion').array)).toEqual(Array.from(title.geometry.getAttribute('aMotion').array))
    const sway = title.geometry.getAttribute('aSway').array
    for (let i = 0; i < 80; i += 1) expect(sway[i * 3 + 2]).toBe(1)
    expect(title.material.stencilWrite).toBe(false)
    expect(title.material.defines?.GAMEPLAY_SNOW).toBeUndefined()
    expect(title.material.depthTest).toBe(false)
    expect(title.mesh.renderOrder).toBe(1000)
    expect(title.mesh.name).toBe('TitleSnow')
    title.dispose(); again.dispose()
  })

  it('halves the flake size from the same random layout and makes flakes slightly translucent', async () => {
    const { GAMEPLAY_SNOW_SIZE_SCALE, GAMEPLAY_SNOW_OPACITY } = await import('./TitleSnow.jsx')
    const title = createTitleSnow({ count: 26, createCanvas: noCanvas })
    const game = createTitleSnow({ count: 26, createCanvas: noCanvas, gameplay: true })
    expect(GAMEPLAY_SNOW_SIZE_SCALE).toBe(0.5)
    expect(GAMEPLAY_SNOW_OPACITY).toBeGreaterThanOrEqual(0.75)
    expect(GAMEPLAY_SNOW_OPACITY).toBeLessThan(1)
    const tm = title.geometry.getAttribute('aMotion').array, gm = game.geometry.getAttribute('aMotion').array
    const ts = title.geometry.getAttribute('aSeed').array, gs = game.geometry.getAttribute('aSeed').array
    for (let i = 0; i < 26; i += 1) {
      expect(gm[i * 4 + 1]).toBeCloseTo(tm[i * 4 + 1] * 0.5, 5) // size
      expect(gm[i * 4]).toBe(tm[i * 4]) // fall speed unchanged
      expect(gm[i * 4 + 2]).toBe(tm[i * 4 + 2]) // screen-plane spin only (front-facing, Terry 12-02)
      expect(gs[i * 4]).toBe(ts[i * 4])
      expect(game.geometry.getAttribute('aSway').array[i * 3 + 2]).toBeCloseTo(GAMEPLAY_SNOW_OPACITY, 5)
    }
    title.dispose(); game.dispose()
  })

  it('is masked behind toon-stencil pixels (characters occlude it) in the same single draw call', async () => {
    const { NotEqualStencilFunc, KeepStencilOp } = await import('three')
    const game = createTitleSnow({ count: 18, createCanvas: noCanvas, gameplay: true })
    expect(game.material.stencilWrite).toBe(true)
    expect(game.material.stencilRef).toBe(1)
    expect(game.material.stencilFunc).toBe(NotEqualStencilFunc)
    expect([game.material.stencilFail, game.material.stencilZFail, game.material.stencilZPass]).toEqual([KeepStencilOp, KeepStencilOp, KeepStencilOp])
    expect(game.material.defines.GAMEPLAY_SNOW).toBe(1)
    expect(game.material.fragmentShader).toContain('#ifdef GAMEPLAY_SNOW')
    expect(game.mesh.name).toBe('GameplaySnow')
    expect(game.geometry.instanceCount).toBe(18)
    game.dispose()
  })

  it('draws the gameplay atlas with a darker, thicker edge than the title atlas', () => {
    const record = () => {
      const strokes = []
      const ctx = new Proxy({}, {
        get: (target, key) => {
          if (key in target) return target[key]
          if (key === 'stroke') return () => { strokes.push([target.strokeStyle, target.lineWidth]) }
          return () => {}
        },
        set: (target, key, value) => { target[key] = value; return true },
      })
      return { canvas: { getContext: () => ctx }, strokes }
    }
    const title = record(); drawSnowflakeAtlas(title.canvas)
    expect(title.strokes[0]).toEqual(['rgb(70, 112, 160)', 11])
    const game = record()
    createTitleSnow({ count: 4, createCanvas: () => game.canvas, gameplay: true }).dispose()
    const [edgeColor, edgeWidth] = game.strokes[0]
    expect(edgeWidth).toBeGreaterThan(11)
    const [r, g, b] = edgeColor.match(/\d+/g).map(Number)
    expect(r + g + b).toBeLessThan(70 + 112 + 160)
    expect(game.strokes[1]).toEqual(['#ffffff', 6])
  })
})
