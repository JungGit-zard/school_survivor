// 좀비학교 테스트 페이지(2026-12-12, Terry: "모든 구현항목이 버튼으로 되어 있고 들어가서 바로바로 해볼 수 있어야 돼",
// "부분부분 쪼개져서"). 웹 /test(프로젝트 마스터만) 또는 QA 앱 빌드(VITE_QA_APP=1)의 첫 화면.
// - 이 페이지 로드는 쓰기 없는 세션이다(lib/testSession.js): 판은 전부 QA 샌드박스, 저장·랭킹·GA4 없음.
// - 화면은 셋 중 하나만: 목록(섹션 메뉴 → 섹션 버튼) | 판(GameplayScreen) | 보기(뷰어 하나). WebGL 캔버스는 많아야 하나.
// - ReadyGameApp·로비·타이틀·설정 모달은 이 청크에 들어오지 않는다(testChunkImports.test.js). 나가는 길은 새로고침뿐.
// - 카메라 줌은 바꾸지 않는다. 목록·보기 화면은 로비 곡을 틀어 두고(LobbyBgm), 판에서는 판 BGM이 이어받는다.
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import ErrorBoundary from './ErrorBoundary.jsx'
import TapFeedbackBurst from './TapFeedbackBurst.jsx'
import LobbyBgm from './LobbyBgm.jsx'
import QaRunPanel from './testpage/QaRunPanel.jsx'
import RunOverlayHost from './testpage/RunOverlayHost.jsx'
import { clearRunOverlay } from './testpage/runOverlay.js'
import { readRunClock } from './testpage/runClock.js'
import { applyTestSessionCopy } from './testpage/testSessionCopy.js'
import {
  SECTION_ORDER,
  buttonsForSection,
  findResultTargetButton,
  isDisabledButton,
  searchButtons,
} from './testpage/sections/index.js'
import { isMobileJoystickEnvironment } from '../lib/mobileInput.js'
import { initKeyboardInput } from '../lib/keyboardInput.js'
import { initPlaytestLogger } from '../lib/playtestLogger.js'
import { STAGE_ENTRY_METRIC_EVENT, stageEntryMetricNames } from '../lib/stageEntryMetrics.js'
import { isQaAppBuild } from '../lib/testSession.js'
import { qaTestActions } from '../lib/qaTestActions.js'
import { useGameStore } from '../store/useGameStore.js'

const GameplayScreen = lazy(() => import('./GameplayScreen.jsx'))
const SfxLayer = lazy(() => import('./SfxLayer.jsx'))

const DARK_GUTTER = '#0a0810'
const viewCache = new Map()
let runtimeInitialized = false

function getLazyView(button) {
  if (!viewCache.has(button.id)) viewCache.set(button.id, lazy(button.view))
  return viewCache.get(button.id)
}

// ReadyGameApp과 같은 판정: 가로:세로 3:4 이하(세로로 긴 화면)면 폰으로 보고 전체 화면.
function isPortraitViewport() {
  if (typeof window === 'undefined') return true
  const w = window.innerWidth || 0
  const h = window.innerHeight || 0
  if (!w || !h) return true
  return w / h <= 0.75
}

function groupButtons(buttons) {
  const groups = []
  for (const button of buttons) {
    const name = button.group ?? ''
    let group = groups.find((g) => g.name === name)
    if (!group) groups.push(group = { name, buttons: [] })
    group.buttons.push(button)
  }
  return groups
}

export default function TestPage() {
  const [mode, setMode] = useState('list') // list | run | view
  const [sectionId, setSectionId] = useState(null)
  const [query, setQuery] = useState('')
  const [viewButton, setViewButton] = useState(null)
  const [toastText, setToastText] = useState('')
  const [infoBox, setInfoBox] = useState(null)
  const [fullBleed, setFullBleed] = useState(isPortraitViewport)
  const [mobileJoystickEnabled, setMobileJoystickEnabled] = useState(false)
  const phoneFrameRef = useRef(null)
  const toastTimerRef = useRef(null)
  const lastMetricRef = useRef(null)

  useEffect(() => {
    if (runtimeInitialized) return
    runtimeInitialized = true
    applyTestSessionCopy()
    initPlaytestLogger()
    initKeyboardInput()
  }, [])

  useEffect(() => {
    const update = () => {
      setFullBleed(isPortraitViewport())
      setMobileJoystickEnabled(isMobileJoystickEnvironment())
    }
    update()
    const media = window.matchMedia?.('(pointer: coarse)')
    media?.addEventListener?.('change', update)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      media?.removeEventListener?.('change', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  // 스테이지 진입 시간(f-perf): 게임이 내보내는 측정 이벤트를 받아 마지막 것만 둔다.
  useEffect(() => {
    const onMetric = (event) => {
      const metric = event.detail ?? {}
      let durationMs = null
      try {
        const names = stageEntryMetricNames(metric.gameKey)
        durationMs = performance.getEntriesByName?.(`${names.ready}:duration`)?.at(-1)?.duration ?? null
      } catch { /* 측정 API가 없는 WebView */ }
      lastMetricRef.current = { ...metric, durationMs }
    }
    window.addEventListener(STAGE_ENTRY_METRIC_EVENT, onMetric)
    return () => window.removeEventListener(STAGE_ENTRY_METRIC_EVENT, onMetric)
  }, [])

  // 결과창 「다시 시작」처럼 판이 새로 열릴 때마다 원하던 무적을 다시 켠다.
  useEffect(() => useGameStore.subscribe((s) => s.gameKey, () => { qaTestActions.reapplyGodAfterReset() }), [])

  useEffect(() => () => clearTimeout(toastTimerRef.current), [])

  const toast = (text) => {
    setToastText(text)
    clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToastText(''), 2200)
  }
  const info = (title, text, { selectable = false } = {}) => setInfoBox({ title, text, selectable })
  const quitToList = () => {
    clearRunOverlay()
    qaTestActions.quitToList()
    setMode('list')
  }
  const openView = (button) => {
    if (!button || isDisabledButton(button)) return
    clearRunOverlay()
    if (mode === 'run') qaTestActions.quitToList()
    setViewButton(button)
    setMode('view')
  }
  const ctx = {
    actions: qaTestActions,
    toast,
    info,
    quitToList,
    openView,
    get lastStageEntryMetric() { return lastMetricRef.current },
    get runClock() { return readRunClock() },
  }

  const press = (button) => {
    if (isDisabledButton(button)) { info(`${button.ko} — ${button.badge}`, button.reason); return }
    try {
      switch (button.kind) {
        case 'note':
          info(button.ko, button.reason ?? '')
          return
        case 'link':
          window.location.assign(button.href)
          return
        case 'view':
          openView(button)
          return
        case 'run': {
          const ok = typeof button.start === 'function'
            ? button.start(qaTestActions) === true
            : qaTestActions.startTestRun(button.run.stageId, button.run)
          if (!ok) { toast('시작하지 못했습니다'); return }
          button.then?.(qaTestActions)
          setMode('run')
          return
        }
        default:
          button.action?.(ctx)
      }
    } catch (error) {
      info(`${button.ko} — 오류`, String(error?.stack || error?.message || error))
    }
  }

  const openResultTarget = (target) => {
    const button = findResultTargetButton(target)
    if (button) openView(button)
    else quitToList()
  }

  const viewportStyle = { ...styles.viewport, ...(fullBleed ? null : { backgroundColor: DARK_GUTTER }) }
  const phoneFrameStyle = fullBleed ? { ...styles.phoneFrame, ...styles.phoneFrameFullBleed } : styles.phoneFrame
  const ViewComponent = mode === 'view' && viewButton ? getLazyView(viewButton) : null

  return (
    <div style={viewportStyle} data-viewport-mode={fullBleed ? 'full' : 'framed'} data-testid="test-page">
      <ErrorBoundary fallback={null}>
        <TapFeedbackBurst />
        <Suspense fallback={null}><SfxLayer /></Suspense>
        {mode !== 'run' && <LobbyBgm />}
      </ErrorBoundary>
      <div ref={phoneFrameRef} style={phoneFrameStyle}>
        {mode === 'list' && (
          <ListScreen
            sectionId={sectionId}
            setSectionId={setSectionId}
            query={query}
            setQuery={setQuery}
            onPress={press}
          />
        )}

        {mode === 'run' && (
          <>
            <ErrorBoundary fallback={({ error, retry }) => <Failure error={error} retry={retry} onBack={quitToList} />}>
              <Suspense fallback={<Loading />}>
                <GameplayScreen
                  isActive
                  mobileJoystickEnabled={mobileJoystickEnabled}
                  phoneFrameRef={phoneFrameRef}
                  onOpenCoinShop={() => openResultTarget('coinShop')}
                  onGoToTitle={quitToList}
                  onGoToLobby={quitToList}
                  onGoToRanking={() => openResultTarget('ranking')}
                  onOpenMissionCenter={() => openResultTarget('missionCenter')}
                  onOpenWeaponEncyclopedia={() => openResultTarget('weaponEncyclopedia')}
                  onOpenRosariRoom={() => openResultTarget('rosariRoom')}
                  devCheatsVisible={false}
                  showGameoverResultImmediately={false}
                />
              </Suspense>
            </ErrorBoundary>
            {/* 스테이지 사이 장면 중 샌드박스 HUD가 못 띄우는 것(스5 해변 바이크·스8 버스 기사) — 플레이 순서 섹션이 건다. */}
            <RunOverlayHost />
            <QaRunPanel ctx={ctx} />
          </>
        )}

        {/* 보기 화면: 테스트 페이지의 닫기는 위 얇은 띠에만 두고 화면은 그 아래로 밀어 낸다(2026-12-13 폰 QA — 떠 있는
            「닫기」가 랭킹·미션·코인상점의 자기 닫기 단추를 덮었다). 본문은 transform으로 fixed 자식까지 가둬 띠를 못 덮는다. */}
        {ViewComponent && (
          <div style={styles.viewHost} data-testid="test-view-host">
            <div style={styles.viewBar} data-testid="test-view-bar">
              <button type="button" style={styles.viewClose} onClick={() => setMode('list')}>← 목록</button>
              <span style={styles.viewBarTitle}>{viewButton.ko}</span>
              <span style={styles.viewBarBadge}>테스트</span>
            </div>
            <div style={styles.viewBody} data-testid="test-view-body">
              <ErrorBoundary fallback={({ error, retry }) => <Failure error={error} retry={retry} onBack={() => setMode('list')} />}>
                <Suspense fallback={<Loading />}>
                  <ViewComponent {...(viewButton.props ?? {})} onClose={() => setMode('list')} onBack={() => setMode('list')} />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        )}

        {toastText && <div role="status" style={styles.toast}>{toastText}</div>}
        {infoBox && (
          <div style={styles.infoBackdrop} onClick={() => setInfoBox(null)}>
            <section role="dialog" aria-label={infoBox.title} style={styles.infoBox} onClick={(e) => e.stopPropagation()}>
              <h2 style={styles.infoTitle}>{infoBox.title}</h2>
              {infoBox.selectable
                ? <SelectableText text={infoBox.text} />
                : <pre style={styles.infoText}>{infoBox.text}</pre>}
              <button type="button" style={styles.infoClose} onClick={() => setInfoBox(null)}>닫기</button>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}

function ListScreen({ sectionId, setSectionId, query, setQuery, onPress }) {
  const section = SECTION_ORDER.find((s) => s.id === sectionId) ?? null
  const counts = useMemo(
    () => Object.fromEntries(SECTION_ORDER.map((s) => [s.id, [buttonsForSection(s.id).length, buttonsForSection(s.id, { inRun: true }).length]])),
    [],
  )
  const results = useMemo(() => searchButtons(query), [query])
  const leave = () => {
    if (isQaAppBuild()) window.location.reload()
    else window.location.assign('/')
  }

  return (
    <div style={styles.list}>
      <header style={styles.header}>
        <div style={styles.badge}>테스트 — 저장 안 됨</div>
        <div style={styles.headerRow}>
          {section
            ? <button type="button" style={styles.back} onClick={() => setSectionId(null)}>← 메뉴</button>
            : <h1 style={styles.title}>좀비학교 테스트</h1>}
          <button type="button" style={styles.leave} onClick={leave}>{isQaAppBuild() ? '새로고침' : '타이틀로 (새로고침)'}</button>
        </div>
        {section && <h1 style={styles.sectionTitle}>{section.ko}</h1>}
        {!section && (
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="버튼 찾기 (이름 또는 id)"
            aria-label="버튼 찾기"
            style={styles.search}
          />
        )}
      </header>

      {!section && query.trim() && (
        <ButtonGrid buttons={results.filter((b) => !b.inRun)} onPress={onPress} empty="찾은 버튼이 없습니다." />
      )}

      {!section && !query.trim() && (
        <nav style={styles.menu} aria-label="테스트 섹션">
          {SECTION_ORDER.map((s) => {
            const [listCount, inRunCount] = counts[s.id]
            return (
              <button key={s.id} type="button" data-section={s.id} style={styles.menuTile} onClick={() => setSectionId(s.id)}>
                <span>{s.ko}</span>
                <span style={styles.menuCount}>{listCount + inRunCount > 0 ? `버튼 ${listCount + inRunCount}` : '준비중'}</span>
              </button>
            )
          })}
        </nav>
      )}

      {section && (
        <>
          {groupButtons(buttonsForSection(section.id)).map((group) => (
            <div key={group.name}>
              {group.name && <h2 style={styles.groupTitle}>{group.name}</h2>}
              <ButtonGrid buttons={group.buttons} onPress={onPress} />
            </div>
          ))}
          {counts[section.id][1] > 0 && (
            <p style={styles.hint}>판 안 버튼 {counts[section.id][1]}개 — 판을 시작한 뒤 왼쪽 위 「테스트」에서 누르세요.</p>
          )}
          {counts[section.id][0] + counts[section.id][1] === 0 && <p style={styles.hint}>아직 버튼이 없습니다 (준비중).</p>}
        </>
      )}
    </div>
  )
}

function ButtonGrid({ buttons, onPress, empty = null }) {
  if (buttons.length === 0) return empty ? <p style={styles.hint}>{empty}</p> : null
  return (
    <div style={styles.grid}>
      {buttons.map((button) => (
        <button
          key={button.id}
          type="button"
          data-qa-button={button.id}
          style={{ ...styles.button, ...(isDisabledButton(button) ? styles.buttonDisabled : null), ...(button.kind === 'note' ? styles.buttonNote : null) }}
          onClick={() => onPress(button)}
        >
          <span>{button.ko}</span>
          {button.badge && <span style={styles.buttonBadge}>{button.badge}</span>}
        </button>
      ))}
    </div>
  )
}

// 자동 복사가 안 되는 WebView용: 읽기 전용 글 상자 + 「전체 선택」(선택한 뒤 길게 눌러 복사).
function SelectableText({ text }) {
  const areaRef = useRef(null)
  const selectAll = () => {
    const area = areaRef.current
    if (!area) return
    area.focus()
    area.select()
    area.setSelectionRange?.(0, area.value.length)
  }
  return (
    <>
      <textarea ref={areaRef} readOnly value={text} aria-label="복사할 글" data-testid="info-selectable" style={styles.infoArea} onFocus={(e) => e.target.select()} />
      <button type="button" style={styles.infoClose} onClick={selectAll}>전체 선택</button>
    </>
  )
}

function Loading() {
  return <div style={styles.loading}>불러오는 중…</div>
}

function Failure({ error, retry, onBack }) {
  return (
    <main role="alert" style={styles.loading}>
      <p style={{ margin: 0 }}>이 화면을 불러오지 못했습니다.</p>
      <pre style={styles.infoText}>{String(error?.stack || error?.message || error || '')}</pre>
      <div style={{ display: 'flex', gap: 8 }}>
        {retry && <button type="button" style={styles.infoClose} onClick={retry}>다시 시도</button>}
        <button type="button" style={styles.infoClose} onClick={onBack}>목록으로</button>
      </div>
    </main>
  )
}

const FONT = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

const styles = {
  viewport: {
    width: '100vw', height: '100vh', maxHeight: '100dvh', backgroundColor: DARK_GUTTER,
    display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  phoneFrame: {
    position: 'relative', width: 'min(100vw, 720px, 56.25dvh)', aspectRatio: '9 / 16', height: 'auto',
    maxHeight: 'min(100vh, 100dvh, 1280px)', flex: '0 0 auto', touchAction: 'none', overscrollBehavior: 'none',
    userSelect: 'none', WebkitUserSelect: 'none', overflow: 'hidden', background: '#16121d',
  },
  phoneFrameFullBleed: { width: '100vw', height: '100dvh', aspectRatio: 'auto', maxHeight: 'none' },
  list: {
    position: 'absolute', inset: 0, overflowY: 'auto', overflowX: 'hidden', touchAction: 'pan-y',
    padding: '0 16px calc(env(safe-area-inset-bottom, 0px) + 24px)', boxSizing: 'border-box',
    background: '#16121d', color: '#f8fafc', fontFamily: FONT,
  },
  header: {
    position: 'sticky', top: 0, zIndex: 2, margin: '0 -16px 12px', padding: 'calc(env(safe-area-inset-top, 0px) + 0px) 16px 10px',
    background: '#16121d', borderBottom: '1px solid #2e2645', display: 'grid', gap: 8,
  },
  badge: {
    margin: '0 -16px', padding: '6px 16px', background: '#b91c1c', color: '#fff7ed',
    fontWeight: 900, fontSize: 14, letterSpacing: 0.5, textAlign: 'center',
  },
  headerRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { margin: 0, fontSize: 20, fontWeight: 900 },
  sectionTitle: { margin: 0, fontSize: 19, fontWeight: 900, color: '#fde68a' },
  back: {
    minHeight: 48, minWidth: 96, padding: '8px 14px', borderRadius: 12, border: '2px solid #fde68a',
    background: '#2b2140', color: '#fde68a', fontWeight: 900, fontSize: 16, cursor: 'pointer',
  },
  leave: {
    minHeight: 48, padding: '8px 12px', borderRadius: 12, border: '1px solid #64748b',
    background: 'transparent', color: '#cbd5e1', fontWeight: 700, fontSize: 13, cursor: 'pointer',
  },
  search: {
    minHeight: 48, width: '100%', boxSizing: 'border-box', padding: '10px 14px', borderRadius: 12,
    border: '2px solid #4c3a7a', background: '#0f0b18', color: '#f8fafc', fontSize: 16, userSelect: 'text',
  },
  menu: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 },
  menuTile: {
    minHeight: 84, padding: '12px', borderRadius: 14, border: '2px solid #a78bfa', background: '#2b145b',
    color: '#f8fafc', fontWeight: 900, fontSize: 16, lineHeight: 1.3, textAlign: 'left', cursor: 'pointer',
    display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 6,
  },
  menuCount: { fontSize: 12, fontWeight: 700, color: '#c4b5fd' },
  groupTitle: { margin: '16px 0 8px', fontSize: 14, fontWeight: 800, color: '#c4b5fd' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 },
  button: {
    minHeight: 56, padding: '10px 12px', borderRadius: 12, border: '2px solid #7c3aed', background: '#1f1336',
    color: '#f8fafc', fontWeight: 800, fontSize: 15, lineHeight: 1.3, textAlign: 'left', cursor: 'pointer',
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, wordBreak: 'keep-all', overflowWrap: 'anywhere',
  },
  buttonDisabled: { borderColor: '#475569', background: '#1f2937', color: '#94a3b8' },
  buttonNote: { borderColor: '#334155', background: '#141022', color: '#cbd5e1', fontWeight: 700 },
  buttonBadge: { fontSize: 11, fontWeight: 800, color: '#fde68a' },
  hint: { margin: '16px 0 0', fontSize: 13, color: '#94a3b8', lineHeight: 1.5 },
  viewHost: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: '#16121d' },
  viewBar: {
    flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 8, boxSizing: 'border-box',
    padding: 'calc(env(safe-area-inset-top, 0px) + 2px) 8px 2px', background: '#0f0b18', borderBottom: '2px solid #b91c1c',
    fontFamily: FONT,
  },
  viewClose: {
    flex: '0 0 auto', minHeight: 44, minWidth: 84, padding: '4px 12px', borderRadius: 10, border: '2px solid #fde68a',
    background: '#2b2140', color: '#fde68a', fontWeight: 900, fontSize: 15, cursor: 'pointer',
  },
  viewBarTitle: {
    flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    color: '#e2e8f0', fontWeight: 800, fontSize: 13,
  },
  viewBarBadge: {
    flex: '0 0 auto', padding: '3px 8px', borderRadius: 999, background: '#b91c1c', color: '#fff7ed',
    fontWeight: 900, fontSize: 12,
  },
  // transform: position:fixed 자식도 이 상자 기준이 되게 해 띠 위로 못 올라오게 한다. 띠만큼 낮아져 100dvh 기준 패널(미션 센터)이
  // 아래로 넘치면 이 상자를 세로로 밀어 끝까지 본다.
  viewBody: {
    position: 'relative', flex: '1 1 auto', minHeight: 0, overflowX: 'hidden', overflowY: 'auto', transform: 'translateZ(0)',
    overscrollBehavior: 'contain',
  },
  loading: {
    position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 12, padding: 16,
    background: '#16121d', color: '#f8fafc', fontFamily: FONT, fontWeight: 800, zIndex: 20,
  },
  toast: {
    position: 'absolute', left: '50%', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)', transform: 'translateX(-50%)',
    zIndex: 2100, maxWidth: '86%', padding: '10px 16px', borderRadius: 999, background: 'rgba(15, 23, 42, 0.94)',
    border: '1px solid #fde68a', color: '#fef9c3', fontFamily: FONT, fontWeight: 800, fontSize: 14, textAlign: 'center',
    pointerEvents: 'none',
  },
  infoBackdrop: {
    position: 'absolute', inset: 0, zIndex: 2200, background: 'rgba(0,0,0,0.6)', display: 'grid', placeItems: 'center', padding: 16,
  },
  infoBox: {
    width: '100%', maxHeight: '80%', overflow: 'auto', boxSizing: 'border-box', padding: 16, borderRadius: 16,
    background: '#1e1b2e', border: '2px solid #a78bfa', color: '#f8fafc', fontFamily: FONT, touchAction: 'pan-y',
    display: 'grid', gap: 12,
  },
  infoTitle: { margin: 0, fontSize: 17, fontWeight: 900 },
  infoText: {
    margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: FONT, fontSize: 14, lineHeight: 1.5,
    userSelect: 'text', WebkitUserSelect: 'text', maxHeight: '50vh', overflow: 'auto',
  },
  infoArea: {
    width: '100%', minHeight: 180, maxHeight: '45vh', boxSizing: 'border-box', padding: 10, borderRadius: 10,
    border: '1px solid #4c3a7a', background: '#0f0b18', color: '#f8fafc', fontFamily: 'ui-monospace, monospace',
    fontSize: 12, lineHeight: 1.45, resize: 'none', userSelect: 'text', WebkitUserSelect: 'text', touchAction: 'pan-y',
  },
  infoClose: {
    minHeight: 48, padding: '8px 18px', borderRadius: 12, border: '2px solid #fde68a', background: '#2b2140',
    color: '#fde68a', fontWeight: 900, fontSize: 16, cursor: 'pointer',
  },
}
