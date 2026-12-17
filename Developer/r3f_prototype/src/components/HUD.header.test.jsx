// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import StageBossBar, { STAGE_BOSS_BAR_POLL_MS, readStageBoss } from './StageBossBar.jsx'
import { enemyBodies } from '../lib/refs.js'
import { setLocale } from '../lib/i18n.js'
import { useGameStore } from '../store/useGameStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host
let root
const q = (id) => host.querySelector(`[data-testid="${id}"]`)

beforeEach(() => {
  host = document.createElement('div')
  root = createRoot(host)
  enemyBodies.clear()
  setLocale('ko')
})
afterEach(() => {
  act(() => root.unmount())
  enemyBodies.clear()
  vi.useRealTimers()
})

const bossBody = (over = {}) => ({ _enemyType: 'B10', _enemyDead: false, _isMatilda: false, _enemyHpRatio: () => 0.4, ...over })

describe('play HUD header', () => {
  it('keeps score, clock and coin/button counts in three separate cells, and the level beside the XP bar', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing', goldSession: 1234, runButtons: 1234 })
    act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
    const row = host.querySelector('.hud-header-row')
    expect([...row.children].map((el) => el.className)).toEqual(['hud-live-score', 'hud-clock', 'hud-gold-chip'])
    // 좌우 칸은 늘 같은 폭이라 시간이 가운데에 고정되고, 긴 숫자는 자기 칸 안에 머문다.
    expect(row.style.gridTemplateColumns).toBe('minmax(0, 1fr) auto minmax(0, 1fr)')
    expect(q('gold-amount').textContent).toBe('1234')
    expect(q('gold-amount').parentElement.contains(q('run-buttons'))).toBe(false)
    expect(q('player-level-label').nextElementSibling).toBe(q('player-xp-bar'))
    expect(q('hud-header').style.pointerEvents).toBe('none')
  })

  it('draws the level badge taller than the XP bar and joins the weapon tray to the left end of the HP panel', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
    // 레벨 칸은 XP 줄보다 크다
    expect(parseInt(q('player-level-label').style.height, 10)).toBeGreaterThan(parseInt(q('player-xp-bar').style.height, 10))
    expect(q('hud-hp-row').style.maxWidth).toBe('300px')
    expect(q('weapon-icon-bar').children.length).toBeGreaterThan(0)
    expect(q('hud-hp-row').style.borderRadius).toBe('0 9px 9px 9px') // 서랍이 붙는 왼쪽 위 모서리만 각지다
  })

  it('puts every notice in the one stack under the header, warnings before toasts', () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing', elapsedMs: 148_000, recentMilestone: { label: '초반 생존 보너스', gold: 1 } })
    act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
    const notes = [...host.querySelectorAll('.hud-note')]
    expect(notes.length).toBe(2)
    for (const note of notes) {
      expect(note.parentElement).toBe(q('hud-notices'))
      expect(note.style.pointerEvents).toBe('none')
      expect(note.style.position).toBe('relative')
    }
    expect(notes[0].textContent).toContain('보스 출현')
    expect(notes[1].textContent).toContain('+1 골드')
  })
})

describe('stage boss health bar', () => {
  it('reads only a live stage boss: never Matilda, a dead body, a chief or a normal zombie', () => {
    const bodies = new Map([
      ['m', bossBody({ _enemyType: 'B01', _isMatilda: true })],
      ['d', bossBody({ _enemyDead: true })],
      ['c', bossBody({ _enemyType: 'E112' })],
      ['e', { _enemyType: 'E01' }],
    ])
    expect(readStageBoss(bodies)).toBeNull()
    bodies.set('b', bossBody({ _enemyHpRatio: () => 0.001 }))
    expect(readStageBoss(bodies)).toEqual({ type: 'B10', pct: 1 }) // 살아 있으면 0%로 보이지 않는다
  })

  it('appears with the boss, follows its HP and goes away when it dies', () => {
    vi.useFakeTimers()
    let ratio = 1
    const body = bossBody({ _enemyHpRatio: () => ratio })
    const tick = () => act(() => { vi.advanceTimersByTime(STAGE_BOSS_BAR_POLL_MS) })
    act(() => root.render(<StageBossBar phase="playing" bossSpawned gameKey={1} />))
    expect(q('stage-boss-bar')).toBeNull()
    enemyBodies.set('b', body)
    tick()
    expect(q('stage-boss-bar').getAttribute('aria-valuenow')).toBe('100')
    expect(q('stage-boss-bar').textContent).toContain('교감 좀비')
    ratio = 0.256
    tick()
    expect(q('stage-boss-bar').textContent).toContain('26%')
    expect(q('stage-boss-bar-fill').style.transform).toBe('scaleX(0.26)')
    body._enemyDead = true
    tick()
    expect(q('stage-boss-bar')).toBeNull()
  })
})
