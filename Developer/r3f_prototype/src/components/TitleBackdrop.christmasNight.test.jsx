// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TitleBackdrop, { TITLE_NIGHT_COLORS } from './TitleBackdrop.jsx'
import { sunnyPalette } from '../lib/uiStyle.js'

function render(date) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(<TitleBackdrop />))
  return { container, unmount: () => act(() => root.unmount()) }
}

// 2026-11-29 Terry: 12월 25일(현지) 자정까지 타이틀 배경 = 크리스마스의 밤 + 보름달 + 산타 썰매 실루엣.
describe('TitleBackdrop Christmas night', () => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('paints a night sky with stars, a full moon, the sleigh silhouette and roof lights through Dec 25 local', () => {
    const { container, unmount } = render(new Date(2026, 11, 25, 23, 59, 0, 0))
    const root = container.querySelector('[data-title-backdrop]')
    expect(root.getAttribute('data-title-night')).toBe('christmas')
    expect(container.querySelector('[data-title-moon]')).not.toBeNull()
    expect(container.querySelector('[data-title-sleigh]')).not.toBeNull()
    expect(container.querySelector('[data-title-string-lights]')).not.toBeNull()
    expect(container.querySelectorAll('[data-title-night-sky] path').length).toBeGreaterThan(10)
    // 창문은 따뜻한 불빛.
    expect(container.innerHTML).toContain(TITLE_NIGHT_COLORS.window)
    unmount()
  })

  it('is exactly the daytime backdrop from Dec 26 00:00 local', () => {
    const { container, unmount } = render(new Date(2026, 11, 26, 0, 0, 0, 0))
    const root = container.querySelector('[data-title-backdrop]')
    expect(root.hasAttribute('data-title-night')).toBe(false)
    expect(container.querySelector('[data-title-moon]')).toBeNull()
    expect(container.querySelector('[data-title-sleigh]')).toBeNull()
    expect(container.querySelector('[data-title-string-lights]')).toBeNull()
    expect(container.querySelector('svg rect').getAttribute('fill')).toBe(sunnyPalette.sky)
    expect(container.innerHTML).not.toContain(TITLE_NIGHT_COLORS.window)
    unmount()
  })
})
