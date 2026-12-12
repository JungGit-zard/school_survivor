// @vitest-environment jsdom
// 2026-12-13 폰 QA: 판 안 「테스트」 단추가 슬테라 레이서의 미니맵(세로 화면 왼쪽 위)을 덮었다.
// 레이서가 떠 있는 동안에는 오른쪽 위(속도 칸 아래)로 옮기고, 레이서가 닫히면 원래 자리로 돌아온다. 터치 타깃은 44px 이상.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setRacerOverlayOpen } from '../../lib/racerOverlayState.js'
import QaRunPanel from './QaRunPanel.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('in-run test toggle docks away from the racer minimap', () => {
  let root
  let container
  afterEach(async () => {
    await act(async () => { root?.unmount() })
    container?.remove()
    setRacerOverlayOpen(false)
  })

  const mount = async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const ctx = { info: vi.fn(), toast: vi.fn(), quitToList: vi.fn(), actions: {} }
    await act(async () => { root.render(<QaRunPanel ctx={ctx} />) })
    return () => container.querySelector('[data-testid="qa-run-toggle"]')
  }

  it('sits top-left during a normal run and moves top-right while a racer is open, then back', async () => {
    const toggle = await mount()
    expect(toggle().style.left).toBe('6px')
    expect(toggle().getAttribute('data-racer-dock')).toBeNull()

    await act(async () => { setRacerOverlayOpen(true) })
    expect(toggle().getAttribute('data-racer-dock')).toBe('top-right')
    expect(toggle().style.left).toBe('auto')
    expect(toggle().style.right).toContain('8px')
    expect(toggle().style.top).toContain('62px')
    expect(toggle().textContent).toBe('테스트')

    await act(async () => { setRacerOverlayOpen(false) })
    expect(toggle().getAttribute('data-racer-dock')).toBeNull()
    expect(toggle().style.left).toBe('6px')
  })

  it('keeps at least a 44 px touch target in both spots', async () => {
    const toggle = await mount()
    for (const open of [false, true]) {
      await act(async () => { setRacerOverlayOpen(open) })
      expect(parseFloat(toggle().style.minHeight)).toBeGreaterThanOrEqual(44)
      expect(parseFloat(toggle().style.minWidth)).toBeGreaterThanOrEqual(44)
    }
  })

  it('still opens the panel while docked over the racer', async () => {
    const toggle = await mount()
    await act(async () => { setRacerOverlayOpen(true) })
    await act(async () => { toggle().click() })
    expect(container.querySelector('[aria-label="테스트 패널"]')).not.toBeNull()
    expect(toggle().textContent).toBe('닫기')
  })
})
