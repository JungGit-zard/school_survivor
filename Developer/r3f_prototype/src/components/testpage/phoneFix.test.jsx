// @vitest-environment jsdom
// 2026-12-13 폰 QA 고침: (2) 테스트 판 나가기 문구는 「기록되지 않아요」, (3) 판 안 진입 시간 보기는 판이 도는 동안
// 실제 경과 시간·스테이지를 보여 준다, (4) 클립보드 API가 없는 WebView에서 플레이 로그 복사가 대체 경로로 동작한다.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { _setTestSessionForTests } from '../../lib/testSession.js'
import { setLocale, t } from '../../lib/i18n.js'
import { advanceRuntimeTime, resetRuntimeTime } from '../../lib/gameRuntimeTime.js'
import { useGameStore } from '../../store/useGameStore.js'
import { applyTestSessionCopy } from './testSessionCopy.js'
import { _resetRunClockForTests, formatRunClockLine, readRunClock, startRunClock } from './runClock.js'
import { copyPlayLog, copyText, formatMetric } from './sections/foundation.js'
import QaRunPanel from './QaRunPanel.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('(2) run-exit wording in a test session', () => {
  afterEach(() => { _setTestSessionForTests(false); setLocale('ko') })

  it('leaves the public wording alone outside a test session', () => {
    _setTestSessionForTests(false)
    expect(applyTestSessionCopy()).toBe(false)
    setLocale('ko')
    expect(t('hud.confirmLobbyBody')).toContain('랭킹에 기록돼요')
    expect(t('hud.confirmResultExitBody')).toContain('랭킹에 기록돼요')
  })

  it('says the score is not recorded in every language once the test page applies it', () => {
    _setTestSessionForTests(true)
    expect(applyTestSessionCopy()).toBe(true)
    setLocale('ko')
    for (const key of ['hud.confirmLobbyBody', 'hud.confirmResultExitBody']) {
      expect(t(key)).toContain('기록되지 않아요')
      expect(t(key)).not.toContain('랭킹에 기록')
    }
    setLocale('en')
    expect(t('hud.confirmLobbyBody')).toMatch(/not recorded/)
    expect(t('hud.confirmResultExitBody')).toMatch(/not recorded/)
    setLocale('ja')
    expect(t('hud.confirmLobbyBody')).toMatch(/記録されません/)
    expect(t('hud.confirmResultExitBody')).toMatch(/記録されません/)
  })
})

describe('(3) run clock and the in-run start-time readout', () => {
  let original
  let warmupPending
  let warmupListeners
  const warmupModule = () => ({
    subscribeStageEntryWarmup: (fn) => { warmupListeners.add(fn); return () => warmupListeners.delete(fn) },
    isStageEntryWarmupPending: (gameKey) => warmupPending.has(gameKey),
  })
  const finishWarmup = (gameKey) => { warmupPending.delete(gameKey); warmupListeners.forEach((fn) => fn()) }
  const flush = () => new Promise((resolve) => { setTimeout(resolve, 0) })

  beforeEach(() => {
    original = useGameStore.getState()
    warmupPending = new Set([41, 42])
    warmupListeners = new Set()
    _resetRunClockForTests()
    resetRuntimeTime()
    useGameStore.setState({ gameKey: 41, currentStageId: 'stage3', elapsedMs: 0, phase: 'playing' })
  })
  afterEach(() => {
    _resetRunClockForTests()
    resetRuntimeTime()
    useGameStore.setState(original, true)
  })

  it('shows the real elapsed time and stage while a run is going, even with no dev entry metric', async () => {
    expect(formatMetric(null, readRunClock())).toContain('아직 측정한 판이 없습니다')
    const stop = startRunClock({ loadWarmupModule: warmupModule })
    await flush()
    advanceRuntimeTime(83_000)
    const running = readRunClock()
    expect(running).toMatchObject({ running: true, stageId: 'stage3', gameKey: 41, entryMs: null })
    const text = formatMetric(null, running)
    expect(text).not.toContain('아직 측정한 판이 없습니다')
    expect(text).toContain('스테이지: stage3')
    expect(text).toContain('판 경과 시간: 1:23')
    expect(text).toContain('아직 예열 중')

    finishWarmup(41)
    const ready = readRunClock()
    expect(ready.entryMs).toBeGreaterThanOrEqual(0)
    expect(formatMetric(null, ready)).toMatch(/진입 시간\(판 열기 → 첫 프레임\): \d+ms/)
    expect(formatRunClockLine(ready)).toMatch(/^stage3 · 1:23 · 진행 중 · 진입 \d+\.\d초$/)

    // 「다시 시작」: 새 gameKey는 진입을 새로 잰다.
    act(() => { useGameStore.setState({ gameKey: 42 }) })
    expect(readRunClock()).toMatchObject({ running: true, gameKey: 42, entryMs: null })
    finishWarmup(42)
    expect(readRunClock().entryMs).not.toBeNull()

    stop()
  })

  it('keeps the dev entry metric lines when one exists for this run', async () => {
    const stop = startRunClock({ loadWarmupModule: warmupModule })
    await flush()
    const metric = { gameKey: 41, stageId: 'stage3', durationMs: 812.4, compileStatus: 'compiled', renderer: { calls: 10, triangles: 20, textures: 3 } }
    const text = formatMetric(metric, readRunClock())
    expect(text).toContain('판 경과 시간')
    expect(text).toContain('셰이더 예열 시간: 812ms')
    expect(text).toContain('그리기 호출 10')
    stop()
  })

  it('the run panel shows a live clock line when opened', async () => {
    vi.useFakeTimers()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const ctx = { info: vi.fn(), toast: vi.fn(), quitToList: vi.fn(), actions: {} }
    try {
      await act(async () => { root.render(<QaRunPanel ctx={ctx} />) })
      advanceRuntimeTime(5_000)
      const toggle = container.querySelector('[data-testid="qa-run-panel"] button')
      await act(async () => { toggle.click() })
      expect(container.querySelector('[data-testid="qa-run-clock"]').textContent).toMatch(/^stage3 · 0:05 · 진행 중/)
      advanceRuntimeTime(2_000)
      await act(async () => { vi.advanceTimersByTime(600) })
      expect(container.querySelector('[data-testid="qa-run-clock"]').textContent).toMatch(/^stage3 · 0:07/)
    } finally {
      act(() => root.unmount())
      container.remove()
      vi.useRealTimers()
    }
  })
})

describe('(4) copy play log without the clipboard API (Android WebView)', () => {
  const makeDoc = (execResult) => {
    const execCommand = vi.fn(() => {
      if (execResult instanceof Error) throw execResult
      return execResult
    })
    return { doc: Object.assign(document.implementation.createHTMLDocument('x'), { execCommand }), execCommand }
  }

  it('falls back to a selected textarea + execCommand("copy") when navigator.clipboard is missing', async () => {
    const { doc, execCommand } = makeDoc(true)
    let selected = ''
    execCommand.mockImplementation(() => {
      const area = doc.querySelector('textarea')
      selected = area.value.slice(area.selectionStart, area.selectionEnd)
      return true
    })
    expect(await copyText('로그 본문', { nav: {}, doc })).toBe(true)
    expect(execCommand).toHaveBeenCalledWith('copy')
    expect(selected).toBe('로그 본문')
    expect(doc.querySelector('textarea')).toBeNull()
  })

  it('falls back when the clipboard API rejects', async () => {
    const { doc, execCommand } = makeDoc(true)
    const nav = { clipboard: { writeText: vi.fn(async () => { throw new Error('NotAllowedError') }) } }
    expect(await copyText('x', { nav, doc })).toBe(true)
    expect(execCommand).toHaveBeenCalledWith('copy')
  })

  it('uses the clipboard API when it works', async () => {
    const { doc, execCommand } = makeDoc(true)
    const nav = { clipboard: { writeText: vi.fn(async () => {}) } }
    expect(await copyText('x', { nav, doc })).toBe(true)
    expect(nav.clipboard.writeText).toHaveBeenCalledWith('x')
    expect(execCommand).not.toHaveBeenCalled()
  })

  it('shows the log in a selectable box when both paths fail', async () => {
    for (const result of [false, new Error('unsupported')]) {
      const { doc } = makeDoc(result)
      const ctx = { toast: vi.fn(), info: vi.fn() }
      expect(await copyPlayLog(ctx, { nav: {}, doc })).toBe(false)
      expect(ctx.toast).not.toHaveBeenCalled()
      expect(ctx.info).toHaveBeenCalledWith(expect.stringContaining('플레이 로그'), expect.any(String), { selectable: true })
      expect(doc.querySelector('textarea')).toBeNull()
    }
  })

  it('toasts on success', async () => {
    const { doc } = makeDoc(true)
    const ctx = { toast: vi.fn(), info: vi.fn() }
    expect(await copyPlayLog(ctx, { nav: {}, doc })).toBe(true)
    expect(ctx.toast).toHaveBeenCalledWith('플레이 로그를 복사했습니다.')
    expect(ctx.info).not.toHaveBeenCalled()
  })
})
