// 판 시계(2026-12-13 폰 QA): 판 안 「스테이지 진입 시간 보기」가 판이 도는 중에도 「측정한 판이 없습니다」만 보였다.
// 게임의 진입 지표(publishStageEntryMetric)는 개발 빌드에서만 나오기 때문이다. 그래서 테스트 페이지가 스스로 잰다:
// - 판이 열린 시각(테스트 패널이 뜰 때, 그리고 「다시 시작」으로 gameKey가 바뀔 때)
// - 셰이더 예열이 끝나 프레임 루프가 풀린 시각(StageEntryRuntimeDiagnostics의 예열 구독) → 진입 시간
// - 지금 경과 시간(게임 런타임 시계)과 스테이지
// 읽기만 한다. 저장도, 게임 상태 변경도 없다.
import { useGameStore } from '../../store/useGameStore.js'
import { getRuntimeElapsedMs } from '../../lib/gameRuntimeTime.js'

const clock = { gameKey: null, openedAt: null, readyAt: null }
const now = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now())

function openRun(gameKey) {
  clock.gameKey = gameKey
  clock.openedAt = now()
  clock.readyAt = null
}

// 예열 모듈은 판 화면 청크에 이미 들어 있다. 테스트 페이지 첫 청크가 R3F를 끌어오지 않도록 동적으로 읽는다.
const loadWarmup = () => import('../StageEntryRuntimeDiagnostics.jsx')

// 판 화면이 떠 있는 동안만 켠다(QaRunPanel 마운트). 돌려준 함수로 끈다.
export function startRunClock({ loadWarmupModule = loadWarmup } = {}) {
  openRun(useGameStore.getState().gameKey)
  let stopped = false
  let unsubscribeWarmup = null
  const unsubscribeStore = useGameStore.subscribe((state, prev) => {
    if (state.gameKey !== prev.gameKey) openRun(state.gameKey)
  })
  const checkReady = (isPending) => {
    if (clock.readyAt == null && clock.gameKey != null && !isPending(clock.gameKey)) clock.readyAt = now()
  }
  Promise.resolve()
    .then(loadWarmupModule)
    .then((mod) => {
      if (stopped || !mod?.subscribeStageEntryWarmup || !mod?.isStageEntryWarmupPending) return
      unsubscribeWarmup = mod.subscribeStageEntryWarmup(() => checkReady(mod.isStageEntryWarmupPending))
      checkReady(mod.isStageEntryWarmupPending)
    })
    .catch(() => { /* 진입 시간만 비고, 경과 시간·스테이지는 그대로 보인다 */ })
  return () => {
    stopped = true
    unsubscribeStore()
    unsubscribeWarmup?.()
  }
}

export function readRunClock() {
  const s = useGameStore.getState()
  const running = clock.gameKey != null && clock.gameKey === s.gameKey
  return {
    running,
    stageId: s.currentStageId ?? null,
    gameKey: s.gameKey ?? null,
    phase: s.phase ?? null,
    elapsedMs: getRuntimeElapsedMs(s.elapsedMs),
    entryMs: running && clock.readyAt != null ? Math.max(0, clock.readyAt - clock.openedAt) : null,
    sinceOpenMs: running && clock.openedAt != null ? Math.max(0, now() - clock.openedAt) : null,
  }
}

export function formatClockTime(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const PHASE_KO = { playing: '진행 중', paused: '멈춤', levelup: '레벨업 선택', gameover: '게임 오버', cleared: '클리어' }

// 판 패널 한 줄 표시.
export function formatRunClockLine(c = readRunClock()) {
  if (!c.running) return '판 없음'
  const entry = c.entryMs != null ? `진입 ${(c.entryMs / 1000).toFixed(1)}초` : '진입 중…'
  return `${c.stageId ?? '?'} · ${formatClockTime(c.elapsedMs)} · ${PHASE_KO[c.phase] ?? c.phase ?? '?'} · ${entry}`
}

export function _resetRunClockForTests() {
  clock.gameKey = null
  clock.openedAt = null
  clock.readyAt = null
}
