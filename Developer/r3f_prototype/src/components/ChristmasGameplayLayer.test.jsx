// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@react-three/fiber', () => ({
  useThree: (selector) => selector({ get: () => ({ size: { width: 390, height: 844 } }) }),
  useFrame: () => {},
}))

vi.mock('./TitleSnow.jsx', () => ({
  default: ({ count, gameplay }) => <div data-testid="gameplay-snow" data-count={String(count)} data-gameplay={String(gameplay)} />,
}))

vi.mock('./ChristmasDecor.jsx', () => ({
  ChristmasDecorSet: ({ x, z, scale }) => <div data-testid="christmas-decor-set" data-x={x} data-z={z} data-scale={scale} />,
}))

const { default: ChristmasGameplayLayer } = await import('./ChristmasGameplayLayer.jsx')
const { GAMEPLAY_SNOW_COUNT_PHONE, CHRISTMAS_STAGE_DECOR } = await import('../lib/christmasSeason.js')

function mount(stageId) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(<ChristmasGameplayLayer stageId={stageId} />))
  return { container, unmount: () => act(() => root.unmount()) }
}

describe('ChristmasGameplayLayer', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete document.documentElement.dataset.reducedEffects
    document.body.innerHTML = ''
  })

  it('shows the decor set and a light snowfall on every public stage until Dec 25 local', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 25, 23, 59, 0, 0))
    for (const stageId of ['stage1', 'stage6']) {
      const { container, unmount } = mount(stageId)
      const set = container.querySelector('[data-testid="christmas-decor-set"]')
      expect(set).not.toBeNull()
      expect(Number(set.getAttribute('data-x'))).toBe(CHRISTMAS_STAGE_DECOR[stageId].x)
      expect(container.querySelector('[data-testid="gameplay-snow"]').getAttribute('data-count')).toBe(String(GAMEPLAY_SNOW_COUNT_PHONE))
      // 2026-12-05: the in-game variant (half size, behind characters); the title never passes it.
      expect(container.querySelector('[data-testid="gameplay-snow"]').getAttribute('data-gameplay')).toBe('true')
      unmount()
    }
  })

  // 2026-12-05: stage 7 now gets the tree + snowman too (decor only, no Santa spawns); drafts stay bare.
  it('decorates stage 7 with the same decor set and snow', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0, 0))
    const { container, unmount } = mount('stage7')
    expect(container.querySelectorAll('[data-testid="christmas-decor-set"]')).toHaveLength(1)
    expect(container.querySelector('[data-testid="gameplay-snow"]')).not.toBeNull()
    unmount()
  })

  it('snows but adds no decor on draft stages', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0, 0))
    const { container, unmount } = mount('stage8')
    expect(container.querySelector('[data-testid="christmas-decor-set"]')).toBeNull()
    expect(container.querySelector('[data-testid="gameplay-snow"]')).not.toBeNull()
    unmount()
  })

  it('mounts nothing at all from Dec 26 00:00 local', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 26, 0, 0, 0, 0))
    const { container, unmount } = mount('stage1')
    expect(container.innerHTML).toBe('')
    unmount()
  })

  it('drops the snow (keeps the still decor) for reduced effects or reduced motion', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 1, 12, 0, 0, 0))
    document.documentElement.dataset.reducedEffects = 'true'
    let view = mount('stage1')
    expect(view.container.querySelector('[data-testid="gameplay-snow"]')).toBeNull()
    expect(view.container.querySelector('[data-testid="christmas-decor-set"]')).not.toBeNull()
    view.unmount()
    delete document.documentElement.dataset.reducedEffects
    vi.stubGlobal('matchMedia', (query) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
    view = mount('stage1')
    expect(view.container.querySelector('[data-testid="gameplay-snow"]')).toBeNull()
    view.unmount()
  })

  it('is mounted by GameCanvas outside the keyed Physics tree (decoration only, no colliders)', () => {
    const canvas = readFileSync(resolve(process.cwd(), 'src/components/GameCanvas.jsx'), 'utf8')
    const layer = readFileSync(resolve(process.cwd(), 'src/components/ChristmasGameplayLayer.jsx'), 'utf8')
    const decor = readFileSync(resolve(process.cwd(), 'src/components/ChristmasDecor.jsx'), 'utf8')
    const physicsEnd = canvas.indexOf('</Physics>')
    expect(canvas.indexOf('<ChristmasGameplayLayer')).toBeGreaterThan(physicsEnd)
    for (const source of [layer, decor]) {
      expect(source).not.toContain('@react-three/rapier')
      expect(source).not.toContain('Collider')
      expect(source).not.toContain('localStorage')
    }
  })
})
