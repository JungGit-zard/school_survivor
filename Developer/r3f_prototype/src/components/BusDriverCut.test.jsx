// @vitest-environment jsdom
// Stage 8 뒤 마을버스 기사 아저씨 컷(Terry 2026-12-12): 기사 대사 → 탑니다 / 타지 않습니다, 판이 끝나면 「종점」 한 줄.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/i18n.js', () => ({
  useT: () => (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
}))
const { emitUiSfx } = vi.hoisted(() => ({ emitUiSfx: vi.fn() }))
vi.mock('../lib/uiSfx.js', () => ({ emitUiSfx }))

import BusDriverCut, {
  BUS_DRIVER_ARRIVAL_LINES,
  BUS_DRIVER_OFFER_LINES,
  BUS_DRIVER_PORTRAIT_SRC,
  BUS_DRIVER_QUESTION_KEY,
  BUS_DRIVER_TAP_GUARD_MS,
  _setBusDriverCutClockForTests,
  isBusDriverCutStage,
} from './BusDriverCut.jsx'

let root, container, nowMs
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  emitUiSfx.mockClear()
  nowMs = 10_000
  _setBusDriverCutClockForTests(() => nowMs)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  _setBusDriverCutClockForTests(null)
  vi.unstubAllGlobals()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const pointerDown = (node) => node.dispatchEvent(new Event('pointerdown', { bubbles: true }))
const tap = () => act(() => pointerDown(q('bus-driver-cut-catcher')))
const click = (id) => act(() => q(id).click())
const wait = (ms = BUS_DRIVER_TAP_GUARD_MS) => { nowMs += ms }
const render = (props) => act(() => root.render(<BusDriverCut {...props} />))
// 컷이 뜬 뒤 오탭 방지 시간이 지난 상태로 선택지까지 간다.
function openChoice(props) {
  render(props)
  wait()
  click('bus-driver-cut-skip')
  wait()
}

describe('BusDriverCut offer', () => {
  it('shows the driver line first, then asks; tapping the empty space on the choice does nothing', () => {
    const onBoard = vi.fn()
    const onDecline = vi.fn()
    render({ onBoard, onDecline })
    expect(q('bus-driver-cut-line').textContent).toBe(BUS_DRIVER_OFFER_LINES[0])
    expect(q('bus-driver-cut-choice')).toBeNull()
    wait()
    for (let i = 0; i < BUS_DRIVER_OFFER_LINES.length; i += 1) tap()
    expect(emitUiSfx).toHaveBeenCalledWith('advance')
    expect(q('bus-driver-cut-line').textContent).toBe(BUS_DRIVER_QUESTION_KEY)
    expect(q('bus-driver-cut-yes').textContent).toBe('hud.busDriverCut.yes')
    expect(q('bus-driver-cut-no').textContent).toBe('hud.busDriverCut.no')
    expect(q('bus-driver-cut-skip')).toBeNull()
    wait()
    tap()
    expect(q('bus-driver-cut-choice')).not.toBeNull()
    expect(onBoard).not.toHaveBeenCalled()
    expect(onDecline).not.toHaveBeenCalled()
  })

  it('ignores taps right after it appears (the finger that was playing)', () => {
    render({ onBoard: vi.fn(), onDecline: vi.fn() })
    tap()
    click('bus-driver-cut-skip')
    expect(q('bus-driver-cut-line').textContent).toBe(BUS_DRIVER_OFFER_LINES[0])
    expect(emitUiSfx).not.toHaveBeenCalled()
    wait(BUS_DRIVER_TAP_GUARD_MS - 1)
    tap()
    expect(q('bus-driver-cut-choice')).toBeNull()
    wait(1)
    tap()
    expect(q('bus-driver-cut-choice')).not.toBeNull()
  })

  it('ignores both choice buttons right after the choices appear (a line-advance tap cannot pick)', () => {
    const onBoard = vi.fn()
    const onDecline = vi.fn()
    render({ onBoard, onDecline })
    wait()
    tap() // 대사 넘김 → 선택지
    click('bus-driver-cut-yes')
    click('bus-driver-cut-no')
    expect(onBoard).not.toHaveBeenCalled()
    expect(onDecline).not.toHaveBeenCalled()
    expect(q('bus-driver-cut-choice')).not.toBeNull()
    wait()
    click('bus-driver-cut-yes')
    expect(onBoard).toHaveBeenCalledTimes(1)
  })

  it('탑니다 calls onBoard exactly once even when clicked twice in one batch, and closes the cut', () => {
    const onBoard = vi.fn()
    const onDecline = vi.fn()
    openChoice({ onBoard, onDecline })
    const yes = q('bus-driver-cut-yes')
    act(() => { yes.click(); yes.click() })
    expect(onBoard).toHaveBeenCalledTimes(1)
    expect(onDecline).not.toHaveBeenCalled()
    expect(q('bus-driver-cut-catcher')).toBeNull()
  })

  it('타지 않습니다 calls onDecline exactly once even when both are hit in one batch', () => {
    const onBoard = vi.fn()
    const onDecline = vi.fn()
    openChoice({ onBoard, onDecline })
    const yes = q('bus-driver-cut-yes')
    const no = q('bus-driver-cut-no')
    act(() => { no.click(); no.click(); yes.click() })
    expect(onDecline).toHaveBeenCalledTimes(1)
    expect(onBoard).not.toHaveBeenCalled()
    expect(q('bus-driver-cut-catcher')).toBeNull()
  })

  it('skip jumps to the choice without choosing for the player, and focuses 탑니다', () => {
    const onBoard = vi.fn()
    const onDecline = vi.fn()
    openChoice({ onBoard, onDecline })
    expect(q('bus-driver-cut-choice')).not.toBeNull()
    expect(document.activeElement).toBe(q('bus-driver-cut-yes'))
    expect(onBoard).not.toHaveBeenCalled()
    expect(onDecline).not.toHaveBeenCalled()
  })

  it('the dialog role sits on the outer layer so skip is inside it', () => {
    render({ onBoard: vi.fn(), onDecline: vi.fn() })
    const dialog = container.querySelector('[role="dialog"]')
    expect(dialog).toBe(q('bus-driver-cut-catcher'))
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toBe('hud.busDriverCut.aria')
    expect(dialog.contains(q('bus-driver-cut-skip'))).toBe(true)
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(1)
  })

  it('choice buttons and skip are at least 44 px tall', () => {
    render({ onBoard: vi.fn(), onDecline: vi.fn() })
    expect(parseFloat(q('bus-driver-cut-skip').style.minHeight)).toBeGreaterThanOrEqual(44)
    wait()
    click('bus-driver-cut-skip')
    expect(parseFloat(q('bus-driver-cut-yes').style.minHeight)).toBeGreaterThanOrEqual(44)
    expect(parseFloat(q('bus-driver-cut-no').style.minHeight)).toBeGreaterThanOrEqual(44)
  })
})

describe('BusDriverCut portrait slot', () => {
  it('renders the node it is given', () => {
    render({ onBoard: vi.fn(), onDecline: vi.fn(), portrait: <span data-testid="driver-portrait">driver</span> })
    expect(q('bus-driver-cut-portrait').contains(q('driver-portrait'))).toBe(true)
    expect(q('bus-driver-cut-portrait-fallback')).toBeNull()
    expect(q('bus-driver-cut-portrait').getAttribute('aria-label')).toBe('hud.busDriverCut.portraitAlt')
  })

  it('without a node: the driver portrait image (bus_driver.webp)', () => {
    expect(String(BUS_DRIVER_PORTRAIT_SRC)).toContain('bus_driver')
    render({ onBoard: vi.fn(), onDecline: vi.fn() })
    expect(q('bus-driver-cut-portrait-img').getAttribute('src')).toBe(String(BUS_DRIVER_PORTRAIT_SRC))
    expect(q('bus-driver-cut-portrait-fallback')).toBeNull()
  })

  it('if the image fails: a green/white village bus (not the yellow Stage 7 academy bus)', () => {
    render({ onBoard: vi.fn(), onDecline: vi.fn() })
    act(() => q('bus-driver-cut-portrait-img').dispatchEvent(new Event('error')))
    expect(q('bus-driver-cut-portrait-img')).toBeNull()
    const fallback = q('bus-driver-cut-portrait-fallback')
    expect(fallback).not.toBeNull()
    expect(fallback.dataset.busColor).toBe('green')
    expect(fallback.innerHTML.toLowerCase()).not.toContain('#ffd84a')
  })
})

describe('BusDriverCut arrival', () => {
  it('shows the end-of-line line, no choice, and finishes once even on a double tap', () => {
    const onFinish = vi.fn()
    const onBoard = vi.fn()
    render({ mode: 'arrival', onFinish, onBoard })
    expect(q('bus-driver-cut-catcher').dataset.mode).toBe('arrival')
    expect(q('bus-driver-cut-line').textContent).toBe(BUS_DRIVER_ARRIVAL_LINES[0])
    expect(q('bus-driver-cut-choice')).toBeNull()
    wait()
    const catcher = q('bus-driver-cut-catcher')
    act(() => { pointerDown(catcher); pointerDown(catcher) })
    expect(onFinish).toHaveBeenCalledTimes(1)
    expect(onBoard).not.toHaveBeenCalled()
    expect(q('bus-driver-cut-catcher')).toBeNull()
  })

  it('the steering finger cannot close it the instant it appears', () => {
    const onFinish = vi.fn()
    render({ mode: 'arrival', onFinish })
    tap()
    click('bus-driver-cut-skip')
    expect(onFinish).not.toHaveBeenCalled()
    expect(q('bus-driver-cut-line').textContent).toBe(BUS_DRIVER_ARRIVAL_LINES[0])
  })

  it('skip finishes the arrival cut once', () => {
    const onFinish = vi.fn()
    render({ mode: 'arrival', onFinish })
    wait()
    const skip = q('bus-driver-cut-skip')
    act(() => { skip.click(); skip.click() })
    expect(onFinish).toHaveBeenCalledTimes(1)
  })
})

describe('BusDriverCut styles', () => {
  it('uses the dialogue styles HUD passes (same look as the Nikuo cut)', () => {
    const ds = {
      catcher: { position: 'absolute', zIndex: 61 },
      skipButton: { minHeight: 44 },
      box: { maxWidth: 333 },
      row: {},
      portraitFrame: { width: 96 },
      line: {},
      hint: {},
    }
    render({ onBoard: vi.fn(), onDecline: vi.fn(), dialogueStyles: ds })
    expect(q('bus-driver-cut-catcher').style.zIndex).toBe('61')
    expect(q('bus-driver-cut-box').style.maxWidth).toBe('333px')
  })

  it('isBusDriverCutStage is only true for a cleared Stage 8', () => {
    expect(isBusDriverCutStage('cleared', 'stage8')).toBe(true)
    expect(isBusDriverCutStage('playing', 'stage8')).toBe(false)
    expect(isBusDriverCutStage('cleared', 'stage3')).toBe(false)
  })
})
