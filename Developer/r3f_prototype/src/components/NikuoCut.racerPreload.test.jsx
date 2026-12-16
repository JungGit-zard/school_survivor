// @vitest-environment jsdom
// 레이서 미리 불러오기(Terry 2026-12-17 "레이싱 로딩이 너무 길다"): 화이트아웃이 끝나면 대사 뒤에서 숨은 iframe으로 불러오고,
// 탑니다는 같은 iframe을 보여 주기만 한다. 숨어 있는 동안 BGM·목소리·포커스는 건드리지 않는다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const bgm = vi.hoisted(() => ({ suspend: vi.fn() }))
const voice = vi.hoisted(() => ({ play: vi.fn(), stop: vi.fn() }))
vi.mock('../lib/streamingBgm.js', async (original) => ({ ...(await original()), setStreamingBgmSuspended: bgm.suspend }))
vi.mock('../lib/dialogueVoice.js', async (original) => ({ ...(await original()), playDialogueVoice: voice.play, stopDialogueVoice: voice.stop }))

import NikuoCut, { BIKE_BEACH_LINES, BIKE_BEACH_RACER_SRC, NIKUO_CUT_LINES, NIKUO_FAIL_LINE, NIKUO_WHITEOUT_MS } from './NikuoCut.jsx'
import { SLTERA_RUN_EXIT_MESSAGE, SLTERA_RUN_READY_MESSAGE, SLTERA_RUN_READY_TIMEOUT_MS, SLTERA_RUN_SRC } from './SlteraRunOverlay.jsx'
import { isRacerOverlayOpen } from '../lib/racerOverlayState.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'

let root, container
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  bgm.suspend.mockClear()
  voice.play.mockClear()
  voice.stop.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const tick = (ms) => act(() => vi.advanceTimersByTime(ms))
const tap = () => act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
const post = (data) => act(() => window.dispatchEvent(new MessageEvent('message', {
  data, origin: window.location.origin, source: q('sltera-run-frame').contentWindow,
})))

function renderCut(props = {}) {
  const onResult = vi.fn()
  act(() => root.render(<NikuoCut dialogueStyles={{}} onResult={onResult} {...props} />))
  tick(NIKUO_WHITEOUT_MS)
  return onResult
}
const toChoice = () => act(() => q('nikuo-cut-skip').click())

describe('NikuoCut preloads the racer behind the dialogue', () => {
  it('mounts it only once the whiteout is done: hidden, inert, game canvas paused, BGM / voice / focus untouched', () => {
    act(() => root.render(<NikuoCut dialogueStyles={{}} onResult={vi.fn()} />))
    tick(NIKUO_WHITEOUT_MS - 1)
    expect(q('sltera-run-overlay')).toBeNull()
    expect(isRacerOverlayOpen()).toBe(false)
    tick(1)
    const overlay = q('sltera-run-overlay')
    const frame = q('sltera-run-frame')
    expect(frame.getAttribute('src')).toBe(SLTERA_RUN_SRC)
    expect(isRacerOverlayOpen()).toBe(true)
    expect(overlay.getAttribute('aria-hidden')).toBe('true')
    expect(overlay.style.opacity).toBe('0')
    expect(overlay.style.pointerEvents).toBe('none')
    // rAF·WebGL이 계속 돌아야 한다 — 숨김 속성으로 끄지 않고, 흰 층 아래에 깐다.
    expect(overlay.style.display).toBe('')
    expect(overlay.style.visibility).toBe('')
    expect(Number(overlay.style.zIndex)).toBeLessThan(Number(q('nikuo-whiteout').style.zIndex))
    expect(frame.getAttribute('tabindex')).toBe('-1')
    expect(q('sltera-run-loading')).toBeNull()

    const focus = vi.spyOn(frame.contentWindow, 'focus').mockImplementation(() => {})
    act(() => frame.dispatchEvent(new Event('load')))
    post({ type: SLTERA_RUN_READY_MESSAGE })
    expect(focus).not.toHaveBeenCalled()
    // 로자리 대사 목소리는 레이서가 준비돼도 끊기지 않는다.
    tap()
    expect(voice.play).toHaveBeenCalledTimes(1)
    voice.stop.mockClear()
    post({ type: SLTERA_RUN_READY_MESSAGE })
    tick(SLTERA_RUN_READY_TIMEOUT_MS * 2)
    expect(voice.stop).not.toHaveBeenCalled()
    expect(bgm.suspend).not.toHaveBeenCalled()
    expect(q('nikuo-cut-line').textContent).toBe(getDialogueText(NIKUO_CUT_LINES[1].id))
  })

  it('탑니다 reveals the same iframe at once: no reload, no loading screen, no fallback button; BGM holds from here', () => {
    renderCut()
    const frame = q('sltera-run-frame')
    const focus = vi.spyOn(frame.contentWindow, 'focus').mockImplementation(() => {})
    post({ type: SLTERA_RUN_READY_MESSAGE })
    toChoice()
    expect(bgm.suspend).not.toHaveBeenCalled()
    act(() => q('nikuo-cut-yes').click())
    const overlay = q('sltera-run-overlay')
    expect(q('sltera-run-frame')).toBe(frame)
    expect(overlay.getAttribute('aria-hidden')).toBeNull()
    expect(overlay.style.opacity).toBe('')
    expect(overlay.style.pointerEvents).toBe('auto')
    expect(frame.getAttribute('tabindex')).toBeNull()
    expect(focus).toHaveBeenCalled()
    expect(voice.stop).toHaveBeenCalled()
    expect(bgm.suspend.mock.calls).toEqual([[true]])
    expect(q('sltera-run-loading')).toBeNull()
    tick(SLTERA_RUN_READY_TIMEOUT_MS * 2)
    expect(q('sltera-run-fallback-exit')).toBeNull()
  })

  it('탑니다 before ready shows the loading screen; the 8 s fallback counts from the reveal, and ready clears both', () => {
    renderCut()
    toChoice()
    tick(SLTERA_RUN_READY_TIMEOUT_MS * 2) // 선택지 앞에서 오래 고민해도
    act(() => q('nikuo-cut-yes').click())
    expect(q('sltera-run-loading').textContent).not.toBe('')
    expect(q('sltera-run-fallback-exit')).toBeNull()
    tick(SLTERA_RUN_READY_TIMEOUT_MS - 1)
    expect(q('sltera-run-fallback-exit')).toBeNull()
    tick(1)
    expect(q('sltera-run-fallback-exit')).not.toBeNull()
    post({ type: SLTERA_RUN_READY_MESSAGE })
    expect(q('sltera-run-loading')).toBeNull()
    expect(q('sltera-run-fallback-exit')).toBeNull()
  })

  it('타지 않습니다 unmounts the hidden racer and gives the game canvas back, BGM never held', () => {
    const onResult = renderCut()
    toChoice()
    act(() => q('nikuo-cut-no').click())
    expect(q('sltera-run-overlay')).toBeNull()
    expect(isRacerOverlayOpen()).toBe(false)
    expect(bgm.suspend).not.toHaveBeenCalled()
    expect(onResult).toHaveBeenCalledTimes(1)
    expect(onResult).toHaveBeenCalledWith({ kills: 0, arrived: false, rode: false })
  })

  it('a racer that fails while hidden does not end the cut; 탑니다 then takes the normal failure path', () => {
    const onResult = renderCut()
    post({ type: SLTERA_RUN_EXIT_MESSAGE, kills: 0, arrived: false })
    expect(onResult).not.toHaveBeenCalled()
    expect(q('nikuo-cut-line').textContent).toBe(getDialogueText(NIKUO_CUT_LINES[0].id))
    toChoice()
    expect(q('nikuo-cut-choice')).not.toBeNull()
    act(() => q('nikuo-cut-yes').click())
    expect(q('sltera-run-overlay')).toBeNull()
    expect(isRacerOverlayOpen()).toBe(false)
    expect(bgm.suspend).not.toHaveBeenCalled()
    expect(q('nikuo-cut-line').textContent).toBe(getDialogueText(NIKUO_FAIL_LINE.id))
    tap()
    expect(onResult).toHaveBeenCalledTimes(1)
    expect(onResult).toHaveBeenCalledWith({ kills: 0, arrived: false, rode: true })
  })

  it('bike legs (no epilogue): preload their own course, and a hidden failure + 탑니다 finishes at once', () => {
    const onResult = renderCut({ lines: BIKE_BEACH_LINES, failLine: null, racerSrc: BIKE_BEACH_RACER_SRC })
    expect(q('sltera-run-frame').getAttribute('src')).toBe(BIKE_BEACH_RACER_SRC)
    post({ type: SLTERA_RUN_EXIT_MESSAGE, kills: 0, arrived: false })
    toChoice()
    act(() => q('nikuo-cut-yes').click())
    expect(onResult).toHaveBeenCalledTimes(1)
    expect(onResult).toHaveBeenCalledWith({ kills: 0, arrived: false, rode: true })
    expect(q('sltera-run-overlay')).toBeNull()
  })
})
