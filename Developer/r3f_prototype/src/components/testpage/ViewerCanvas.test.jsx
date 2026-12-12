// @vitest-environment jsdom
// 테스트 페이지 뷰어(P5) 검사: 캔버스는 한 번에 하나(두 번째 뷰어가 뜨면 첫 뷰어는 캔버스를 내린다),
// 테스트 세션에서만 phase를 'playing'으로 두었다가 닫을 때 되돌린다, 떠 있는 동안 DPR은 1.5 상한.
// GPU가 없으므로 캔버스(자기 Canvas를 가진 미리보기 포함)만 자리표시 div로 바꾼다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal()),
  Canvas: () => <div data-testid="gl-canvas" />,
}))
vi.mock('../GraphicsStudioPreview.jsx', () => ({ default: () => <div data-testid="gl-canvas" /> }))
vi.mock('../StageBossPreview.jsx', () => ({ default: () => <div data-testid="gl-canvas" /> }))
vi.mock('../VfxPreviewScenes.jsx', () => ({ default: () => <div data-testid="gl-canvas" />, PortalCentered: () => null }))

const { default: ViewerCanvas, MISC_VIEW_MODELS, VIEWER_KINDS, VIEWER_STATIC_PHASE, _viewerStackSizeForTests, capDevicePixelRatio } = await import('./ViewerCanvas.jsx')
const { default: VISUALS, MISC_MODELS } = await import('./sections/visuals.js')
const { useGameStore } = await import('../../store/useGameStore.js')
const { _setTestSessionForTests } = await import('../../lib/testSession.js')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host
let root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  _setTestSessionForTests(false)
})

const canvases = () => host.querySelectorAll('[data-testid="gl-canvas"]').length
const viewers = () => [...host.querySelectorAll('[data-testid="viewer-canvas"]')]

describe('ViewerCanvas (one WebGL canvas at a time)', () => {
  it('mounting a second viewer takes the canvas from the first; closing it gives it back; nothing left after unmount', () => {
    act(() => root.render(<ViewerCanvas kind="misc" model="sltera" title="슬테라" />))
    expect(canvases()).toBe(1)
    act(() => root.render(<>
      <ViewerCanvas key="a" kind="misc" model="sltera" title="슬테라" />
      <ViewerCanvas key="b" kind="studio" itemId="player" title="로자리" />
    </>))
    expect(canvases()).toBe(1)
    expect(viewers().map((v) => v.dataset.viewerActive)).toEqual(['false', 'true'])
    act(() => root.render(<ViewerCanvas key="a" kind="misc" model="sltera" title="슬테라" />))
    expect(canvases()).toBe(1)
    expect(viewers().map((v) => v.dataset.viewerActive)).toEqual(['true'])
    act(() => root.render(null))
    expect(canvases()).toBe(0)
    expect(_viewerStackSizeForTests()).toBe(0)
  })

  it('every viewer kind used by the buttons renders exactly one canvas', () => {
    const kinds = new Set(VISUALS.filter((b) => b.kind === 'view').map((b) => b.props.kind))
    for (const kind of kinds) expect(VIEWER_KINDS, kind).toContain(kind)
    for (const kind of kinds) {
      const sample = VISUALS.find((b) => b.kind === 'view' && b.props.kind === kind)
      act(() => root.render(<ViewerCanvas key={sample.id} {...sample.props} />))
      expect(canvases(), sample.id).toBe(1)
      expect(host.textContent).toContain(sample.props.title)
    }
  })

  it('every misc model button has a model in the viewer', () => {
    for (const [model] of MISC_MODELS) expect(typeof MISC_VIEW_MODELS[model], model).toBe('function')
  })

  it('in a test session the store phase is playing while a viewer is open and restored after', () => {
    _setTestSessionForTests(true)
    useGameStore.setState({ phase: 'gameover' })
    act(() => root.render(<ViewerCanvas kind="crit" title="치명타" />))
    expect(useGameStore.getState().phase).toBe('playing')
    act(() => root.render(<><ViewerCanvas key="1" kind="crit" title="a" /><ViewerCanvas key="2" kind="vfx" scene="hits" title="b" /></>))
    expect(useGameStore.getState().phase).toBe('playing')
    act(() => root.render(null))
    expect(useGameStore.getState().phase).toBe('gameover')
  })

  it('pickup and chest viewers leave the phase alone so the game pickup/open logic stays paused (phone QA 2026-12-13)', () => {
    _setTestSessionForTests(true)
    useGameStore.setState({ phase: 'gameover' })
    act(() => root.render(<ViewerCanvas key="coin" kind="studio" itemId="pickup-gold-coin" title="금화" />))
    expect(useGameStore.getState().phase).toBe('gameover')
    // 아래에 'playing' 뷰어가 있어도 맨 위(금화)가 정한다. 금화를 닫으면 다시 'playing'.
    act(() => root.render(<><ViewerCanvas key="crit" kind="crit" title="a" /><ViewerCanvas key="chest" kind="studio" itemId="stage-object-treasure-chest" title="상자" /></>))
    expect(useGameStore.getState().phase).toBe('gameover')
    act(() => root.render(<ViewerCanvas key="crit" kind="crit" title="a" />))
    expect(useGameStore.getState().phase).toBe('playing')
    act(() => root.render(null))
    expect(useGameStore.getState().phase).toBe('gameover')
    // 스토어의 처음 phase는 'playing'이라 테스트 페이지는 보통 'playing'으로 열린다 → 멈춤 phase로 두고 닫으면 되돌린다.
    useGameStore.setState({ phase: 'playing' })
    act(() => root.render(<ViewerCanvas key="coin2" kind="studio" itemId="pickup-gold-coin" title="금화" />))
    expect(useGameStore.getState().phase).toBe(VIEWER_STATIC_PHASE)
    expect(VIEWER_STATIC_PHASE).not.toBe('playing')
    act(() => root.render(null))
    expect(useGameStore.getState().phase).toBe('playing')
  })

  it('outside a test session the viewer never touches the game phase', () => {
    _setTestSessionForTests(false)
    useGameStore.setState({ phase: 'menu' })
    act(() => root.render(<ViewerCanvas kind="crit" title="치명타" />))
    expect(useGameStore.getState().phase).toBe('menu')
    act(() => root.render(null))
    expect(useGameStore.getState().phase).toBe('menu')
  })

  it('caps devicePixelRatio at 1.5 while a viewer is open and restores it after', () => {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, enumerable: true, writable: true, value: 2.625 })
    act(() => root.render(<ViewerCanvas kind="studio" itemId="player" title="로자리" />))
    expect(window.devicePixelRatio).toBe(1.5)
    act(() => root.render(null))
    expect(window.devicePixelRatio).toBe(2.625)
    const restore = capDevicePixelRatio(1.5, { devicePixelRatio: 1 })
    expect(typeof restore).toBe('function')
  })
})
