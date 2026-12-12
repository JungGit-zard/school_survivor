// 판 안 테스트 패널(P0). 왼쪽 위 작은 「테스트」 단추(조이스틱 자리와 멀리) → 아래에서 올라오는 판(높이 최대 45%).
// 섹션마다 탭, inRun:true 버튼만 보인다. 판 위에 겹칠 뿐 HUD·GameplayScreen은 건드리지 않는다.
// 안전은 패널이 아니라 각 동작 함수의 qaSandboxRun 확인이 지킨다.
// 판 시계(runClock.js): 패널이 떠 있는 동안 판 경과 시간·스테이지·진입 시간을 재고, 패널 맨 위 한 줄로 보여 준다.
// 레이서 중 도킹(2026-12-13 폰 QA): 슬테라 레이서 iframe이 떠 있으면(racerOverlayState) 「테스트」 단추를 오른쪽 위,
// 레이서의 속도 칸 바로 아래로 옮긴다. 왼쪽 위 기본 자리는 레이서 세로 화면의 미니맵(왼쪽 위 88px)을 덮었다.
// 오른쪽 위 그 자리는 세로에선 도로 화면뿐, 가로에선 HUD(왼쪽 위)·조작부(아래 절반) 밖이다. 테스트 페이지 전용 — 공개 게임 무관.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { isRacerOverlayOpen, subscribeRacerOverlay } from '../../lib/racerOverlayState.js'
import { SECTION_ORDER, buttonsForSection, isDisabledButton } from './sections/index.js'
import { formatRunClockLine, startRunClock } from './runClock.js'

const stop = (event) => event.stopPropagation()

export default function QaRunPanel({ ctx }) {
  const [open, setOpen] = useState(false)
  const tabs = useMemo(
    () => SECTION_ORDER.map((section) => ({ ...section, buttons: buttonsForSection(section.id, { inRun: true }) }))
      .filter((section) => section.buttons.length > 0),
    [],
  )
  const [tabId, setTabId] = useState(() => tabs[0]?.id ?? null)
  const tab = tabs.find((t) => t.id === tabId) ?? tabs[0]
  const [clockLine, setClockLine] = useState('')
  const racerOpen = useSyncExternalStore(subscribeRacerOverlay, isRacerOverlayOpen, isRacerOverlayOpen)

  useEffect(() => startRunClock(), [])
  useEffect(() => {
    if (!open) return undefined
    const tick = () => setClockLine(formatRunClockLine())
    tick()
    const id = setInterval(tick, 500)
    return () => clearInterval(id)
  }, [open])

  const press = (button) => {
    if (isDisabledButton(button)) {
      ctx.info(button.ko, button.reason)
      return
    }
    try {
      const result = button.action(ctx)
      if (result === false) ctx.toast('지금은 할 수 없습니다 (샌드박스 판이 아님)')
    } catch (error) {
      ctx.info(`${button.ko} — 오류`, String(error?.stack || error?.message || error))
    }
  }

  return (
    <div onPointerDown={stop} onTouchStart={stop} data-testid="qa-run-panel">
      <button
        type="button"
        data-testid="qa-run-toggle"
        data-racer-dock={racerOpen ? 'top-right' : undefined}
        style={racerOpen ? { ...styles.toggle, ...styles.toggleRacerDock } : styles.toggle}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {open ? '닫기' : '테스트'}
      </button>
      {open && (
        <section style={styles.sheet} aria-label="테스트 패널">
          <div style={styles.clock} data-testid="qa-run-clock" aria-live="off">{clockLine}</div>
          <div style={styles.tabs}>
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                style={{ ...styles.tab, ...(t.id === tab?.id ? styles.tabActive : null) }}
                onClick={() => setTabId(t.id)}
              >
                {t.ko}
              </button>
            ))}
          </div>
          <div style={styles.grid}>
            {tab?.buttons.map((button) => (
              <button
                key={button.id}
                type="button"
                data-qa-button={button.id}
                style={{ ...styles.button, ...(isDisabledButton(button) ? styles.buttonDisabled : null) }}
                onClick={() => press(button)}
              >
                {button.ko}
                {button.badge && <span style={styles.badge}>{button.badge}</span>}
              </button>
            ))}
          </div>
          <button type="button" style={styles.quit} onClick={() => { setOpen(false); ctx.quitToList() }}>
            목록으로 나가기
          </button>
        </section>
      )}
    </div>
  )
}

const styles = {
  toggle: {
    position: 'absolute', top: 'calc(env(safe-area-inset-top, 0px) + 64px)', left: 6, zIndex: 2001,
    minWidth: 56, minHeight: 44, padding: '6px 10px', borderRadius: 10, border: '2px solid #fde68a',
    background: 'rgba(127, 29, 29, 0.88)', color: '#fff7ed', fontWeight: 900, fontSize: 14, cursor: 'pointer',
  },
  // 레이서 세로: 미니맵 왼쪽 위(8~96px), 시간 가운데 위, 속도 오른쪽 위(8px~약 53px), 조작 줄 맨 아래. 속도 칸 아래 오른쪽 가장자리가 빈다.
  toggleRacerDock: {
    top: 'calc(env(safe-area-inset-top, 0px) + 62px)', left: 'auto', right: 'calc(env(safe-area-inset-right, 0px) + 8px)',
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 2000, maxHeight: '45%',
    display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px calc(env(safe-area-inset-bottom, 0px) + 10px)',
    background: 'rgba(17, 12, 28, 0.95)', borderTop: '3px solid #fde68a', color: '#f8fafc',
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif', touchAction: 'pan-y',
  },
  clock: { flex: '0 0 auto', fontSize: 12, fontWeight: 800, color: '#fde68a', fontVariantNumeric: 'tabular-nums' },
  tabs: { display: 'flex', gap: 6, overflowX: 'auto', flex: '0 0 auto' },
  tab: {
    flex: '0 0 auto', minHeight: 44, padding: '6px 12px', borderRadius: 999, border: '1px solid #64748b',
    background: '#1e1b2e', color: '#e2e8f0', fontWeight: 700, fontSize: 13, cursor: 'pointer',
  },
  tabActive: { background: '#fde68a', color: '#1c1917', borderColor: '#fde68a' },
  grid: {
    display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, overflowY: 'auto', flex: '1 1 auto',
  },
  button: {
    minHeight: 52, padding: '8px 10px', borderRadius: 12, border: '2px solid #a78bfa', background: '#2b145b',
    color: '#f8fafc', fontWeight: 800, fontSize: 15, lineHeight: 1.25, textAlign: 'left', cursor: 'pointer',
  },
  buttonDisabled: { borderColor: '#475569', background: '#1f2937', color: '#94a3b8' },
  badge: { marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#fde68a' },
  quit: {
    flex: '0 0 auto', minHeight: 48, borderRadius: 12, border: '2px solid #fca5a5', background: '#450a0a',
    color: '#fff1f2', fontWeight: 900, fontSize: 15, cursor: 'pointer',
  },
}
