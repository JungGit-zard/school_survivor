// @vitest-environment jsdom
// DEV 전용 QA 전환 컷(Stage 6 → 7 바이크, Terry 2026-11-29). NikuoCut 재사용: 니쿠오 「타려면 타라」 한 줄 →
// 탑니다(레이서 schoolyard-to-village) / 타지 않습니다 → onDone. 레이서 실패도 에필로그 없이 onDone.
// Stage 3 결과 확정(finalizeDeferredStageResult)은 절대 부르지 않고, 결과는 Terry 결정 대기 훅으로만 간다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hook = vi.hoisted(() => ({ onResult: vi.fn() }))
vi.mock('../lib/qaSandbox.js', async (original) => ({ ...(await original()), onQaTransitionRacerResult: hook.onResult }))

import QaStageTransition, { QA_TRANSITION_LINES, QA_TRANSITION_RACER_SRC } from './QaStageTransition.jsx'
import { NIKUO_WHITEOUT_MS } from './NikuoCut.jsx'
import { SLTERA_RUN_EXIT_MESSAGE, SLTERA_RUN_SRC } from './SlteraRunOverlay.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { getDialogueText } from '../dialogues/dialogueStore.js'

let root, container, originalState, originalLocale, finalize
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  finalize = vi.fn()
  useGameStore.setState({ finalizeDeferredStageResult: finalize })
  hook.onResult.mockReset()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useGameStore.setState(originalState, true)
  setLocale(originalLocale)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)

function renderCut() {
  const onDone = vi.fn()
  act(() => root.render(<QaStageTransition onDone={onDone} />))
  act(() => vi.advanceTimersByTime(NIKUO_WHITEOUT_MS))
  return onDone
}

function toChoice() {
  act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
}

describe('QA Stage 6 → 7 transition cut', () => {
  it('Nikuo says only 「타려면 타라」 and the choice asks about the bike', () => {
    renderCut()
    expect(QA_TRANSITION_LINES).toEqual([{ id: 'transition.stage7.nikuo.001', speaker: 'nikuo' }])
    expect(q('nikuo-cut-line').textContent).toBe(getDialogueText('transition.stage7.nikuo.001'))
    expect(q('nikuo-cut-line').textContent).toBe('타려면 타라.')
    expect(q('nikuo-cut-portrait').getAttribute('data-speaker')).toBe('nikuo')
    toChoice()
    expect(q('nikuo-cut-line').textContent).toBe('바이크에 타시겠습니까?')
  })

  it('타지 않습니다 → onDone; no Stage 3 finalize', () => {
    const onDone = renderCut()
    toChoice()
    act(() => q('nikuo-cut-no').click())
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(finalize).not.toHaveBeenCalled()
    expect(hook.onResult).toHaveBeenCalledWith({ kills: 0, arrived: false, rode: false })
  })

  it('탑니다 → village course racer; a failed ride still continues with no epilogue', () => {
    const onDone = renderCut()
    toChoice()
    act(() => q('nikuo-cut-yes').click())
    const frame = q('sltera-run-frame')
    expect(frame.getAttribute('src')).toBe(QA_TRANSITION_RACER_SRC)
    expect(QA_TRANSITION_RACER_SRC).toContain('course=schoolyard-to-village')
    expect(QA_TRANSITION_RACER_SRC).not.toBe(SLTERA_RUN_SRC)
    act(() => window.dispatchEvent(new MessageEvent('message', {
      data: { type: SLTERA_RUN_EXIT_MESSAGE, kills: 4, arrived: false },
      origin: window.location.origin,
      source: frame.contentWindow,
    })))
    expect(q('sltera-run-overlay')).toBeNull()
    expect(q('nikuo-cut-catcher')).toBeNull()
    expect(onDone).toHaveBeenCalledTimes(1)
    expect(finalize).not.toHaveBeenCalled()
    expect(hook.onResult).toHaveBeenCalledWith({ kills: 4, arrived: false, rode: true })
  })
})
