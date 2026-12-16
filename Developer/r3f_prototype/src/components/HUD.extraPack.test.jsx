// @vitest-environment jsdom
// 「한 무리 더!」 알림: 게임 시계 30초 간격, 경고(보스·마틸다·편대·치프)가 항상 이긴다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { announceExtraPack, resetExtraPackNotice, setExtraPackListener } from '../lib/extraPackNotice.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { useGameStore } from '../store/useGameStore.js'

describe('announceExtraPack 간격', () => {
  it('게임 시계 30초에 한 번만 알리고, 건너뛴 알림은 간격을 쓰지 않으며, 새 판에서 초기화된다', () => {
    resetExtraPackNotice()
    let accept = false
    const listener = vi.fn(() => accept)
    const off = setExtraPackListener(listener)
    const at = (ms) => { setRuntimeElapsedMs(ms); announceExtraPack(); return listener.mock.calls.length }
    expect(at(10_000)).toBe(1) // 경고에 밀려 건너뜀
    accept = true
    expect(at(18_000)).toBe(2) // 띄움
    expect(at(18_000)).toBe(2) // 일시정지: 게임 시계가 멈춰 있으면 몇 번을 불러도 그대로
    expect(at(47_999)).toBe(2)
    expect(at(48_000)).toBe(3)
    resetExtraPackNotice()
    expect(at(5_000)).toBe(4)
    off()
    expect(at(90_000)).toBe(4)
  })
})

describe('HUD 추가 무리 알림', () => {
  let root
  let host
  const toast = () => host.querySelector('[data-testid="extra-pack-toast"]')
  const playAt = (ms) => act(() => { setRuntimeElapsedMs(ms); useGameStore.setState({ phase: 'playing', elapsedMs: ms }) })
  const announce = () => act(() => announceExtraPack())

  beforeEach(() => {
    vi.useFakeTimers()
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    _resetFirebaseProgressForTests()
    _seedHydratedFirebaseProgressForTests({ uid: 'extra-pack-test' }, { progress: { records: { stage3BossDefeats: 1 } } })
    expect(useGameStore.getState().resetGame('stage4')).not.toBe(false)
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<HUD onOpenCoinShop={() => {}} onGoToTitle={() => {}} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.useRealTimers()
  })

  it('1.5초 뒤 사라지고 터치를 막지 않는다', () => {
    playAt(80_000)
    announce()
    expect(toast().textContent).toContain('한 무리 더!')
    expect(toast().style.pointerEvents).toBe('none')
    act(() => { vi.advanceTimersByTime(1499) })
    expect(toast()).not.toBeNull()
    act(() => { vi.advanceTimersByTime(1) })
    expect(toast()).toBeNull()
  })

  // stage4: 편대 예고 105.5~108초, 보스 카운트다운 150초 직전, 마틸다 카운트다운 205~210초.
  it.each([['편대', 106_000], ['보스', 149_000], ['마틸다', 206_000]])('%s 경고 중에는 건너뛴다', (_label, ms) => {
    playAt(ms)
    announce()
    expect(toast()).toBeNull()
  })

  it('보이는 중에 경고가 뜨면 물러나고 경고가 끝나도 다시 나오지 않는다', () => {
    playAt(105_000)
    announce()
    expect(toast()).not.toBeNull()
    playAt(105_600)
    expect(toast()).toBeNull()
    playAt(108_100)
    expect(toast()).toBeNull()
  })

  it('치프 등장 배너에도 자리를 내준다', () => {
    const chief = document.createElement('div')
    chief.dataset.testid = 'chief-spawn-banner'
    playAt(80_000)
    announce()
    expect(toast()).not.toBeNull()
    document.body.append(chief)
    act(() => { vi.advanceTimersByTime(100) })
    expect(toast()).toBeNull()
    playAt(115_000)
    announce()
    expect(toast()).toBeNull()
    chief.remove()
  })
})
