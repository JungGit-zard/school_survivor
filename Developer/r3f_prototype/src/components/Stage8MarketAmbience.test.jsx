// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const handles = []
vi.mock('../lib/marketAmbience.js', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    startMarketAmbience: vi.fn(() => {
      const handle = { setLevel: vi.fn(), stop: vi.fn(), isSounding: () => true }
      handles.push(handle)
      return handle
    }),
  }
})

const { default: Stage8MarketAmbience } = await import('./Stage8MarketAmbience.jsx')
const { startMarketAmbience, MARKET_AMBIENCE_DUCK_LEVEL } = await import('../lib/marketAmbience.js')

let root, container
const render = (props) => act(() => root.render(<Stage8MarketAmbience {...props} />))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  handles.length = 0
  startMarketAmbience.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('Stage8MarketAmbience', () => {
  it('makes no sound at all on Stages 1-7 (and 9+)', () => {
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage9', undefined]) {
      render({ stageId, phase: 'playing' })
    }
    expect(startMarketAmbience).not.toHaveBeenCalled()
  })

  it('starts once on Stage 8 and follows the phase without restarting (shop card, level-up, retry)', () => {
    render({ stageId: 'stage8', phase: 'paused' }) // 첫 판 인트로(일시정지)부터 낮게 깔린다
    expect(startMarketAmbience).toHaveBeenCalledTimes(1)
    const handle = handles[0]
    expect(handle.setLevel).toHaveBeenLastCalledWith(MARKET_AMBIENCE_DUCK_LEVEL)
    render({ stageId: 'stage8', phase: 'playing' })
    expect(handle.setLevel).toHaveBeenLastCalledWith(1)
    render({ stageId: 'stage8', phase: 'paused' }) // 상점 카드(pauseSource 'shop')
    expect(handle.setLevel).toHaveBeenLastCalledWith(MARKET_AMBIENCE_DUCK_LEVEL)
    render({ stageId: 'stage8', phase: 'gameover' })
    expect(handle.setLevel).toHaveBeenLastCalledWith(0)
    render({ stageId: 'stage8', phase: 'playing' }) // 재도전
    expect(handle.setLevel).toHaveBeenLastCalledWith(1)
    expect(startMarketAmbience).toHaveBeenCalledTimes(1)
    expect(handle.stop).not.toHaveBeenCalled()
  })

  it('stops (with its fade) when leaving Stage 8 or unmounting', () => {
    render({ stageId: 'stage8', phase: 'playing' })
    render({ stageId: 'stage9', phase: 'playing' })
    expect(handles[0].stop).toHaveBeenCalledTimes(1)
    render({ stageId: 'stage8', phase: 'playing' })
    act(() => root.unmount())
    root = createRoot(container)
    expect(handles[1].stop).toHaveBeenCalledTimes(1)
  })
})
