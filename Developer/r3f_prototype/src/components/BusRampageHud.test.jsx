// @vitest-environment jsdom
// Stage 8 뒤 마을버스 보너스 판 HUD(Terry 2026-12-12): 남은 시간 + 친 좀비 수만. HP·무기·XP·주인공 표식 없음.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/i18n.js', () => ({
  useT: () => (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
}))

import BusRampageHud, {
  BUS_RAMPAGE_BUMP_GAP_MS,
  BUS_RAMPAGE_URGENT_SEC,
  _setBusRampageHudClockForTests,
  formatBusRampageSeconds,
  normalizeBusRampageKills,
} from './BusRampageHud.jsx'
import { useGameStore } from '../store/useGameStore.js'

let root, container, nowMs
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  nowMs = 1000
  _setBusRampageHudClockForTests(() => nowMs)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  _setBusRampageHudClockForTests(null)
  vi.unstubAllGlobals()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const render = (props) => act(() => root.render(<BusRampageHud {...props} />))
const bumpCount = () => Number(q('bus-rampage-kills-count').dataset.bump)

describe('BusRampageHud', () => {
  it('shows the remaining whole seconds and the run-over count', () => {
    render({ remainingSec: 45, kills: 7 })
    expect(q('bus-rampage-time').textContent).toBe('hud.busRampage.seconds:{"sec":45}')
    expect(q('bus-rampage-time').getAttribute('role')).toBe('timer')
    expect(q('bus-rampage-kills').textContent).toBe('hud.busRampage.killsLabel7')
  })

  it('draws nothing but the time and the counter (no HP, weapon slots, XP, buttons or hero marker)', () => {
    render({ remainingSec: 30, kills: 3 })
    const ids = [...container.querySelectorAll('[data-testid]')].map((node) => node.dataset.testid).sort()
    expect(ids).toEqual(['bus-rampage-hud', 'bus-rampage-kills', 'bus-rampage-kills-count', 'bus-rampage-time'])
    expect(container.querySelector('progress, svg, canvas, button')).toBeNull()
  })

  it('spans the top with 8px sides (no 50% + translate), never blocks touches, never reaches the bottom', () => {
    render({ remainingSec: 30, kills: 0 })
    const style = q('bus-rampage-hud').style
    expect(style.pointerEvents).toBe('none')
    expect(style.position).toBe('absolute')
    expect(style.top).toContain('safe-area-inset-top')
    expect(style.left).toBe('8px')
    expect(style.right).toBe('8px')
    expect(style.transform).toBe('')
    expect(style.maxWidth).toBe('')
    expect(style.bottom).toBe('')
  })

  it('renders nothing until a finite number of seconds arrives', () => {
    for (const remainingSec of [undefined, null, NaN, Infinity, -Infinity, 'abc']) {
      render({ remainingSec, kills: 3 })
      expect(q('bus-rampage-hud')).toBeNull()
    }
    render({ remainingSec: 12, kills: 3 })
    expect(q('bus-rampage-hud')).not.toBeNull()
  })

  it('cleans odd inputs: negative → 0, fractional seconds round up, fractional kills round down', () => {
    expect(formatBusRampageSeconds(-3)).toBe(0)
    expect(formatBusRampageSeconds(0.01)).toBe(1)
    expect(formatBusRampageSeconds(44.2)).toBe(45)
    expect(formatBusRampageSeconds(undefined)).toBeNull()
    expect(formatBusRampageSeconds(Infinity)).toBeNull()
    expect(normalizeBusRampageKills(-1)).toBe(0)
    expect(normalizeBusRampageKills('4.9')).toBe(4)
    expect(normalizeBusRampageKills(Infinity)).toBe(0)
    expect(normalizeBusRampageKills(undefined)).toBe(0)
    render({ remainingSec: -5, kills: -2 })
    expect(q('bus-rampage-time').textContent).toBe('hud.busRampage.seconds:{"sec":0}')
    expect(q('bus-rampage-kills-count').textContent).toBe('0')
  })

  it('bumps on a new hit, not at mount and not when only the time changes', () => {
    render({ remainingSec: 45, kills: 0 })
    expect(bumpCount()).toBe(0)
    expect(q('bus-rampage-kills-count').classList.contains('busr-bump')).toBe(false)
    nowMs += 500
    render({ remainingSec: 44, kills: 1 })
    expect(bumpCount()).toBe(1)
    expect(q('bus-rampage-kills-count').classList.contains('busr-bump')).toBe(true)
    const node = q('bus-rampage-kills-count')
    nowMs += 500
    render({ remainingSec: 43, kills: 1 })
    expect(q('bus-rampage-kills-count')).toBe(node)
    expect(bumpCount()).toBe(1)
  })

  it('does not re-trigger the bump within the gap during a kill streak, then bumps again', () => {
    render({ remainingSec: 45, kills: 0 })
    nowMs += 500
    render({ remainingSec: 45, kills: 1 })
    expect(bumpCount()).toBe(1)
    const node = q('bus-rampage-kills-count')
    for (let k = 2; k <= 5; k += 1) {
      nowMs += 40 // 0.16초 안에 4번 더 친다
      render({ remainingSec: 45, kills: k })
    }
    expect(bumpCount()).toBe(1)
    expect(q('bus-rampage-kills-count')).toBe(node) // 다시 붙지 않아 애니메이션이 처음부터 다시 걸리지 않는다
    expect(q('bus-rampage-kills-count').textContent).toBe('5') // 수는 바로바로 바뀐다
    nowMs += BUS_RAMPAGE_BUMP_GAP_MS
    render({ remainingSec: 44, kills: 6 })
    expect(bumpCount()).toBe(2)
    expect(q('bus-rampage-kills-count')).not.toBe(node)
  })

  it('uses transform only for the bump and switches it off for reduced motion / reduced effects', () => {
    render({ remainingSec: 45, kills: 1 })
    const css = container.querySelector('style').textContent
    expect(css).toMatch(/@keyframes busrBump \{[^}]*transform: scale/)
    expect(css).not.toMatch(/@keyframes busrBump[^@]*(top|left|width|height|opacity):/)
    expect(css).toContain('@media (prefers-reduced-motion: reduce) { .busr-bump { animation: none; } }')
    expect(css).toContain(':root[data-reduced-effects="true"] .busr-bump { animation: none; }')
  })

  it('marks the last seconds as urgent', () => {
    render({ remainingSec: BUS_RAMPAGE_URGENT_SEC + 1, kills: 0 })
    expect(q('bus-rampage-time').dataset.urgent).toBe('false')
    render({ remainingSec: BUS_RAMPAGE_URGENT_SEC, kills: 0 })
    expect(q('bus-rampage-time').dataset.urgent).toBe('true')
  })

  it('is memoised (same props do not re-render)', () => {
    expect(BusRampageHud.$$typeof).toBe(Symbol.for('react.memo'))
  })

  it('without props it reads only busRampage.kills / remainingSec from the store itself', () => {
    const original = useGameStore.getState().busRampage
    try {
      act(() => useGameStore.setState({ busRampage: null }))
      render({})
      expect(q('bus-rampage-hud')).toBeNull()
      act(() => useGameStore.setState({ busRampage: { active: true, kills: 4, remainingSec: 30, done: false } }))
      expect(q('bus-rampage-time').textContent).toBe('hud.busRampage.seconds:{"sec":30}')
      expect(q('bus-rampage-kills-count').textContent).toBe('4')
      act(() => useGameStore.setState({ busRampage: { active: true, kills: 5, remainingSec: 29, done: false } }))
      expect(q('bus-rampage-kills-count').textContent).toBe('5')
    } finally {
      act(() => useGameStore.setState({ busRampage: original ?? null }))
    }
  })

  it('has a compact layout for a narrow or short game frame (container query, smaller timer, pill on the same row)', () => {
    render({ remainingSec: 30, kills: 2 })
    const css = container.querySelector('style').textContent
    expect(css).toMatch(/@container \(max-width: 260px\), \(max-height: 420px\) \{/)
    expect(css).toMatch(/\.busr-root \{ flex-direction: row !important;/)
    expect(css).toMatch(/\.busr-time \{ font-size: 26px !important; \}/)
    expect(q('bus-rampage-hud').classList.contains('busr-root')).toBe(true)
    expect(q('bus-rampage-time').classList.contains('busr-time')).toBe(true)
    expect(q('bus-rampage-kills').classList.contains('busr-kills')).toBe(true)
  })
})
