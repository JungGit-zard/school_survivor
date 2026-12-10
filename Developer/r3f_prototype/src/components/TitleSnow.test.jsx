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

  // 2026-12-11 Terry "타이틀 화면 떨어지는 눈송이의 양 절반": 80/110/36 → 40/55/18.
  it('halves the title flake count (phone 40, wide 55) and keeps fewer for reduced motion', () => {
    expect(titleSnowCount({ width: 390, height: 844 })).toBe(TITLE_SNOW_COUNT_PHONE)
    expect(titleSnowCount({ width: 1280, height: 800 })).toBe(TITLE_SNOW_COUNT_WIDE)
    expect(titleSnowCount({ width: 390, height: 844, reducedMotion: true })).toBe(TITLE_SNOW_COUNT_REDUCED)
    expect([TITLE_SNOW_COUNT_PHONE, TITLE_SNOW_COUNT_WIDE, TITLE_SNOW_COUNT_REDUCED]).toEqual([40, 55, 18])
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
    // 결정 4종 × 흰 선 한 번 = 4번 긋는다(2026-12-11 Terry "테두리 없어" — 외곽선 패스 없음).
    // 6갈래라 종류마다 회전이 6의 배수만큼 일어난다.
    expect(calls.stroke).toBe(4)
    expect(calls.rotate % 6).toBe(0)
    expect(calls.rotate).toBeGreaterThanOrEqual(24)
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
// toon-stencil (characters/props) pixel. Since 2026-12-11 both title and gameplay flakes are pure white with no edge.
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
    const { GAMEPLAY_SNOW_SIZE_SCALE, GAMEPLAY_SNOW_OPACITY, GAMEPLAY_SNOW_ATLAS_PAD } = await import('./TitleSnow.jsx')
    const title = createTitleSnow({ count: 26, createCanvas: noCanvas })
    const game = createTitleSnow({ count: 26, createCanvas: noCanvas, gameplay: true })
    expect(GAMEPLAY_SNOW_SIZE_SCALE).toBe(0.5)
    expect(GAMEPLAY_SNOW_OPACITY).toBeGreaterThanOrEqual(0.75)
    expect(GAMEPLAY_SNOW_OPACITY).toBeLessThan(1)
    const tm = title.geometry.getAttribute('aMotion').array, gm = game.geometry.getAttribute('aMotion').array
    const ts = title.geometry.getAttribute('aSeed').array, gs = game.geometry.getAttribute('aSeed').array
    for (let i = 0; i < 26; i += 1) {
      // 게임 화면 아틀라스 칸이 PAD배(그림자 번짐 자리)라 사각형도 PAD배 — 보이는 결정 크기는 타이틀의 절반 그대로.
      expect(gm[i * 4 + 1]).toBeCloseTo(tm[i * 4 + 1] * 0.5 * GAMEPLAY_SNOW_ATLAS_PAD, 5) // size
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
    // 12-11부터 게임 화면 눈도 순백 — 셰이더에 게임 전용 색조 분기가 없다.
    expect(game.material.fragmentShader).not.toContain('#ifdef GAMEPLAY_SNOW')
    expect(game.mesh.name).toBe('GameplaySnow')
    expect(game.geometry.instanceCount).toBe(18)
    game.dispose()
  })

  // 2026-12-11 Terry "눈송이는 희게 테두리 없어": one pure-white stroke per crystal, no coloured edge, no tint.
  // 게임 화면만 결정 뒤에 아주 옅은 회색 번짐(그림자)을 깐다 — S4 급식실 흰 바닥에서 묻히지 않게. 또렷한 테두리는 없다.
  it('draws pure white flakes with no outline; gameplay adds only a soft, low-alpha blurred shadow', async () => {
    const { GAMEPLAY_SNOW_SHADOW } = await import('./TitleSnow.jsx')
    const record = () => {
      const strokes = []
      const stack = []
      const target = { shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, shadowOffsetX: 0 }
      const ctx = new Proxy(target, {
        get: (t, key) => {
          if (key in t) return t[key]
          if (key === 'save') return () => { stack.push({ ...t }) }
          if (key === 'restore') return () => { Object.assign(t, stack.pop() ?? {}) }
          if (key === 'stroke') return () => { strokes.push({ color: t.strokeStyle, shadowColor: t.shadowColor, blur: t.shadowBlur, offset: t.shadowOffsetX }) }
          return () => {}
        },
        set: (t, key, value) => { t[key] = value; return true },
      })
      const canvas = { getContext: () => ctx }
      return { canvas, strokes }
    }
    const title = record(); drawSnowflakeAtlas(title.canvas)
    expect(title.canvas.width).toBe(256)
    expect(title.strokes).toHaveLength(4) // one stroke per crystal variant — no edge pass underneath
    for (const stroke of title.strokes) {
      expect(stroke.color).toBe('#ffffff')
      expect(stroke.offset).toBe(0)
    }

    const game = record()
    const snow = createTitleSnow({ count: 4, createCanvas: () => game.canvas, gameplay: true })
    expect(game.canvas.width).toBe(512)
    // 보이는 붓질: 결정마다 순백 한 번, 그림자 없음(번짐은 따로 깐다).
    const visible = game.strokes.filter((stroke) => stroke.offset === 0)
    expect(visible).toHaveLength(4)
    for (const stroke of visible) {
      expect(stroke.color).toBe('#ffffff')
      expect(stroke.blur).toBe(0)
    }
    // 번짐 붓질: 붓은 캔버스 밖(오프셋 ≥ 캔버스 폭)이라 그림자만 찍힌다. 큰 blur + 낮은 알파 회색 = 또렷한 가장자리 없음.
    const shadows = game.strokes.filter((stroke) => stroke.offset !== 0)
    expect(shadows).toHaveLength(4 * GAMEPLAY_SNOW_SHADOW.passes)
    for (const stroke of shadows) {
      expect(stroke.offset).toBeGreaterThanOrEqual(game.canvas.width)
      expect(stroke.blur).toBeGreaterThanOrEqual(12)
      const [r, g, b, a] = stroke.shadowColor.match(/[\d.]+/g).map(Number)
      expect(a).toBeLessThanOrEqual(0.6)
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(40) // 회색 계열(남색·색 테두리 아님)
    }
    expect(snow.material.fragmentShader).not.toMatch(/gl_FragColor\.rgb\s*\*=/)
    snow.dispose()
  })
})
