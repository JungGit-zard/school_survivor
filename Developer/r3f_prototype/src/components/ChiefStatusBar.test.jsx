// @vitest-environment jsdom
// 치프(중간보스) 등장 배너 — 별도 HP 게이지 없이 '중간보스 등장!' 1초(2026-11-29 Terry).
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChiefSpawnBanner, { CHIEF_BANNER_MS, CHIEF_STATUS_POLL_MS, chiefStatusView } from './ChiefStatusBar.jsx'
import { EnemyEntityPool } from '../lib/enemyEntityPool.js'
import { enemyPool } from '../lib/refs.js'
import { setLocale } from '../lib/i18n.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const scratch = () => ({ index: -1, typeCode: 0, hp: 0, maxHp: 0 })

describe('chiefStatusView', () => {
  it('살아 있는 치프만 집고, 일반 좀비는 무시한다', () => {
    const pool = new EnemyEntityPool()
    pool.spawn({ type: 'E01', x: 0, y: 0, z: 0, hp: 8, maxHp: 8, visualScale: 1 })
    expect(chiefStatusView(pool, scratch())).toBeNull()
    pool.spawn({ type: 'E89', x: 1, y: 0, z: 0, hp: 300, maxHp: 400, visualScale: 1 })
    expect(chiefStatusView(pool, scratch())).toEqual({ type: 'E89', ratio: 0.75 })
  })
})

describe('ChiefSpawnBanner', () => {
  let host
  let root
  beforeEach(() => {
    vi.useFakeTimers()
    setLocale('ko')
    for (let i = 0; i <= enemyPool.highestActive; i += 1) if (enemyPool.active[i]) enemyPool.despawnIndex(i, enemyPool.generation[i])
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    for (let i = 0; i <= enemyPool.highestActive; i += 1) if (enemyPool.active[i]) enemyPool.despawnIndex(i, enemyPool.generation[i])
    vi.useRealTimers()
  })

  const banner = () => host.querySelector('[data-testid="chief-spawn-banner"]')

  it('치프가 나타나면 "중간보스 등장!"을 1초만 보이고, HP 게이지는 그리지 않는다', () => {
    act(() => root.render(<ChiefSpawnBanner phase="playing" />))
    expect(banner()).toBeNull()
    enemyPool.spawn({ type: 'E89', x: 0, y: 0, z: 0, hp: 200, maxHp: 400, visualScale: 1 })
    act(() => { vi.advanceTimersByTime(CHIEF_STATUS_POLL_MS) })
    expect(banner()?.textContent).toBe('중간보스 등장!')
    expect(banner().style.pointerEvents).toBe('none')
    expect(banner().style.maxWidth).toBe('100%') // 폭은 HUD 안내 칸(좌우 14px 여백)이 정한다
    expect(host.querySelector('[data-testid="chief-status-bar"], [data-testid="chief-status-fill"]')).toBeNull()
    act(() => { vi.advanceTimersByTime(CHIEF_BANNER_MS) })
    expect(banner()).toBeNull()
    // 치프가 살아 있는 동안 다시 뜨지 않는다(일시정지 후 재개 포함).
    act(() => root.render(<ChiefSpawnBanner phase="paused" />))
    act(() => root.render(<ChiefSpawnBanner phase="playing" />))
    act(() => { vi.advanceTimersByTime(CHIEF_STATUS_POLL_MS * 5) })
    expect(banner()).toBeNull()
  })

  it('플레이 중이 아니거나 숨김이면 그리지 않는다', () => {
    enemyPool.spawn({ type: 'E89', x: 0, y: 0, z: 0, hp: 400, maxHp: 400, visualScale: 1 })
    act(() => root.render(<ChiefSpawnBanner phase="paused" />))
    expect(banner()).toBeNull()
    act(() => root.render(<ChiefSpawnBanner phase="playing" hidden />))
    expect(banner()).toBeNull()
  })

  it('영어·일본어 문구', () => {
    setLocale('en')
    enemyPool.spawn({ type: 'E89', x: 0, y: 0, z: 0, hp: 400, maxHp: 400, visualScale: 1 })
    act(() => root.render(<ChiefSpawnBanner phase="playing" />))
    expect(banner()?.textContent).toBe('Mid-boss incoming!')
    act(() => setLocale('ja'))
    expect(banner()?.textContent).toBe('中ボス出現！')
    setLocale('ko')
  })
})
