// @vitest-environment jsdom
// 2026-12-05 phone QA (Galaxy A24, signed in, live): touch hint instead of keyboard keys, cross D-pad,
// back button says where it goes (lobby).
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ touch: false }))
vi.mock('../lib/mobileInput.js', () => ({ isMobileJoystickEnvironment: () => env.touch }))
vi.mock('@react-three/fiber', () => ({ Canvas: () => null, useFrame: vi.fn(), useThree: vi.fn(), useStore: vi.fn() }))
vi.mock('@react-three/drei', () => ({ Html: ({ children }) => children, useGLTF: Object.assign(vi.fn(), { preload: vi.fn(), clear: vi.fn() }) }))
import RosariRoom from './RosariRoom.jsx'
import RosariWardrobeBody, { WardrobeAngleControls } from './RosariWardrobePanel.jsx'
import { t } from '../lib/i18n.js'

let container, root
const render = (node) => act(() => root.render(node))
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); env.touch = false })

describe('Rosari room touch HUD', () => {
  it('touch devices get a touch hint, never the arrow-key/WASD/ESC line', () => {
    env.touch = true
    render(<RosariRoom onBack={vi.fn()} />)
    const hint = container.querySelector('[data-room-hint-input]')
    expect(hint.dataset.roomHintInput).toBe('touch')
    expect(hint.textContent).toBe(t('rosariRoom.hintTouch'))
    expect(container.textContent).not.toContain('WASD')
    expect(container.textContent).not.toContain('ESC')
  })
  it('keyboard devices keep the key hint', () => {
    render(<RosariRoom onBack={vi.fn()} />)
    const hint = container.querySelector('[data-room-hint-input]')
    expect(hint.dataset.roomHintInput).toBe('keys')
    expect(hint.textContent).toContain('WASD')
  })
  it('lays the move pad out as a cross: up on top, left/right in the middle, down at the bottom', () => {
    render(<RosariRoom onBack={vi.fn()} />)
    const pad = container.querySelector(`[aria-label="${t('rosariRoom.moveControlsAria')}"]`)
    expect(pad.style.gridTemplateAreas).toBe('". up ." "left . right" ". down ."')
    const areas = Object.fromEntries([...pad.querySelectorAll('button')].map((b) => [b.textContent, b.style.gridArea]))
    expect(areas).toEqual({ '▲': 'up', '◀': 'left', '▶': 'right', '▼': 'down' })
    // Reading/tab order follows the cross: up, left, right, down.
    expect([...pad.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['▲', '◀', '▶', '▼'])
  })
  it('the back button names the lobby, where it goes', () => {
    const onBack = vi.fn()
    render(<RosariRoom onBack={onBack} />)
    const back = [...container.querySelectorAll('button')].find((b) => b.textContent === t('rosariRoom.back'))
    expect(t('rosariRoom.back')).toBe('← 로비')
    act(() => back.click())
    expect(onBack).toHaveBeenCalledTimes(1)
  })
  it('wardrobe angle hint drops the ←/→ key mention on touch', () => {
    render(<WardrobeAngleControls active="front" onChoose={vi.fn()} touch />)
    expect(container.textContent).toContain(t('outfit.wardrobe.rotateHintTouch'))
    expect(container.textContent).not.toContain('←/→')
  })
  it('dense (portrait sheet) cards are shorter and leave the balance to the header', () => {
    render(<RosariWardrobeBody currentOutfitId="default" onSelect={vi.fn()} dense />)
    expect(container.querySelector('[data-button-balance]')).toBeNull()
    const card = container.querySelector('[data-outfit-id]')
    expect(card.style.minHeight).toBe('74px')
    render(<RosariWardrobeBody currentOutfitId="default" onSelect={vi.fn()} />)
    expect(container.querySelector('[data-button-balance]')).not.toBeNull()
    expect(container.querySelector('[data-outfit-id]').style.minHeight).toBe('92px')
  })
})
