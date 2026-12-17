// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import LobbyBoss from './LobbyBoss.jsx'
import { LOBBY_BOSS_ART } from '../lib/lobbyBossArt.js'
import { VISIBLE_STAGE_IDS, getStageConfig } from '../lib/stageConfig.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('draws every released stage boss as one still picture without a WebGL canvas, and plays the one-second showtime', () => {
  vi.useFakeTimers()
  const host = document.createElement('div')
  const root = createRoot(host)
  for (const id of VISIBLE_STAGE_IDS) {
    const stage = getStageConfig(id)
    const bossType = stage.lobbyBossType ?? stage.bossType
    const art = LOBBY_BOSS_ART[bossType]
    expect(art, id).toBeTruthy()
    act(() => root.render(<LobbyBoss key={id} bossType={bossType} bodyHeight={200} framing={{ zoom: 137, panX: 0, panY: 0 }} />))
    expect(host.querySelector('canvas')).toBeNull()
    const img = host.querySelector('img')
    expect(img.getAttribute('src')).toContain(`boss_${bossType}_s`)
    // 스튜디오 zoom을 키워도 카드 밖으로 커지지 않고, 몸 높이는 카드가 정한 값 그대로다.
    expect(parseFloat(img.style.height) * art.body).toBeCloseTo(200, 1)
    expect(parseFloat(img.style.left) + parseFloat(img.style.width) * art.cx).toBeCloseTo(0, 1)
  }
  act(() => root.render(<LobbyBoss bossType="B04" hero motionToken={1} />))
  const box = host.querySelector('[data-testid="stage-boss-preview"]')
  expect(host.querySelector('img').getAttribute('src')).toContain('boss_B04.webp')
  expect(box.dataset.motionActive).toBe('true')
  act(() => vi.advanceTimersByTime(1000))
  expect(box.dataset.motionActive).toBe('false')
  act(() => root.unmount())
  vi.useRealTimers()
})
