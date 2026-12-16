// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import HUD from './HUD.jsx'
import { joystickDir } from '../lib/refs.js'
import { useViewZoom } from '../lib/viewZoom.js'
import { useGameStore } from '../store/useGameStore.js'

let container, root
const button = () => container.querySelector('[data-testid="view-zoom"]')
const click = () => act(() => button().dispatchEvent(new MouseEvent('click', { bubbles: true })))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useViewZoom.setState({ zoomedIn: false })
  useGameStore.getState().resetGame('stage1')
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
})
afterEach(() => { act(() => root.unmount()); container.remove(); useViewZoom.setState({ zoomedIn: false }) })

describe('view button', () => {
  it('is a labelled 44px toggle that turns the closer view on and off without pausing or moving', () => {
    expect(button().type).toBe('button')
    expect(button().getAttribute('aria-label')).toBe('시점: 로자리 크게 보기')
    expect([button().style.width, button().style.height]).toEqual(['44px', '44px'])
    expect(button().getAttribute('aria-pressed')).toBe('false')
    const off = button().innerHTML
    click()
    expect(useViewZoom.getState().zoomedIn).toBe(true)
    expect(button().getAttribute('aria-pressed')).toBe('true')
    expect(button().innerHTML).not.toBe(off)
    expect(useGameStore.getState().phase).toBe('playing')
    expect(joystickDir.active).toBe(false)
    click()
    expect(useViewZoom.getState().zoomedIn).toBe(false)
    expect(button().getAttribute('aria-pressed')).toBe('false')
  })

  // A second finger (the first one holds the joystick) never gets a browser click, so the release itself must toggle once.
  it('toggles once on touch release inside the button, and not when the finger slid off', () => {
    button().getBoundingClientRect = () => ({ left: 300, right: 344, top: 500, bottom: 544 })
    const release = (clientX, clientY) => {
      const event = new Event('touchend', { bubbles: true, cancelable: true })
      event.changedTouches = [{ clientX, clientY }]
      act(() => button().dispatchEvent(event))
      return event.defaultPrevented
    }
    expect(release(320, 520)).toBe(true) // default prevented: the browser adds no second click
    expect(useViewZoom.getState().zoomedIn).toBe(true)
    release(100, 520)
    expect(useViewZoom.getState().zoomedIn).toBe(true)
  })

  it('stays on across a restart and a stage change, and sits above the shop button where stages have shops', () => {
    click()
    expect(button().style.getPropertyValue('--hud-view-bottom')).toBe('152px')
    act(() => useGameStore.getState().resetGame('stage1'))
    expect(button().getAttribute('aria-pressed')).toBe('true')
    act(() => useGameStore.setState({ currentStageId: 'stage8' }))
    expect(button().getAttribute('aria-pressed')).toBe('true')
    expect(button().style.getPropertyValue('--hud-view-bottom')).toBe('226px')
  })

  it('is not shown in the bus round or on the result screen', () => {
    act(() => useGameStore.setState({ phase: 'cleared', currentStageId: 'stage8', busRampage: { active: true, kills: 0, remainingSec: 45 } }))
    expect(button()).toBeNull()
    act(() => useGameStore.setState({ phase: 'gameover', busRampage: null }))
    expect(button()).toBeNull()
  })
})
