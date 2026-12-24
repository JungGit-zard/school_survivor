// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TitleBackdrop from './TitleBackdrop.jsx'
import { TITLE_NIGHT_COLORS } from '../title/looks/skyParts.jsx'
import { TITLE_LOOKS } from '../title/looks/index.js'
import { sunnyPalette } from '../lib/uiStyle.js'

function render(date, look) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => root.render(<TitleBackdrop look={look} />))
  return { container, unmount: () => act(() => root.unmount()) }
}

// 2026-11-29 Terry: 12월 25일(현지) 자정까지 타이틀 배경 = 크리스마스의 밤 + 보름달 + 산타 썰매 실루엣.
describe.each(TITLE_LOOKS.map((look) => [look.id, look]))('TitleBackdrop seasons in %s', (_, look) => {
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('paints a night sky with stars, a full moon and the sleigh silhouette through Dec 25 local', () => {
    const { container, unmount } = render(new Date(2026, 11, 25, 23, 59, 0, 0), look)
    const root = container.querySelector('[data-title-backdrop]')
    expect(root.getAttribute('data-title-night')).toBe('christmas')
    expect(container.querySelector('[data-title-moon]')).not.toBeNull()
    expect(container.querySelector('[data-title-sleigh]')).not.toBeNull()
    expect(container.querySelectorAll('[data-title-night-sky] path').length).toBeGreaterThan(10)
    if (look.id === 'classic') { // 창문은 따뜻한 불빛, 지붕에는 전구 줄
      expect(container.innerHTML).toContain(TITLE_NIGHT_COLORS.window)
      expect(container.querySelector('[data-title-string-lights]')).not.toBeNull()
    }
    unmount()
  })

  it('takes every Christmas thing down from Dec 26 00:00 local and keeps its own time of day', () => {
    const { container, unmount } = render(new Date(2026, 11, 26, 0, 0, 0, 0), look)
    const root = container.querySelector('[data-title-backdrop]')
    expect(container.querySelector('[data-title-sleigh]')).toBeNull()
    expect(container.querySelector('[data-title-string-lights]')).toBeNull()
    if (look.alwaysNight) {
      expect(root.getAttribute('data-title-night')).toBe('moon')
      expect(container.querySelector('[data-title-moon]')).not.toBeNull()
    } else {
      expect(root.hasAttribute('data-title-night')).toBe(false)
      expect(container.querySelector('[data-title-moon]')).toBeNull()
      expect(container.querySelector('svg rect').getAttribute('fill')).toBe(sunnyPalette.sky)
      expect(container.innerHTML).not.toContain(TITLE_NIGHT_COLORS.window)
    }
    unmount()
  })
})
