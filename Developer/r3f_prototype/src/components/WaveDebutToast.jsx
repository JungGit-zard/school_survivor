import { useEffect, useRef, useState } from 'react'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { useT } from '../lib/i18n.js'
import { uiPalette, uiType } from '../lib/uiStyle.js'
import { WAVE_DEBUT_SHOW_MS, advanceWaveDebut, createWaveDebutQueue, isWaveDebutIdle, noteWaveDebut, setWaveDebutListener, waveDebutRoleInfo } from '../lib/waveDebutNotice.js'
import { getZombieTypeLabel } from '../lib/zombieEncyclopedia.js'
import { useGameStore } from '../store/useGameStore.js'
import HudNotice from './HudNotice.jsx'

const TICK_MS = 100
// 같은 오른쪽 위 자리를 쓰는 스테이지 안내(Stage4HazardGuide·Stage5CallGuide)가 떠 있으면 비켜서 기다린다.
const GUIDE_BAND_SELECTOR = '[data-testid="stage4-hazard-guide"], [data-testid="stage5-call-guide"]'

function guideBandTaken() {
  return typeof document !== 'undefined' && document.querySelector(GUIDE_BAND_SELECTOR) != null
}

// 역할 줄은 '종류 · 무엇을 하나' 꼴이다. 한 줄 안내에는 뒤쪽 풀이만 쓴다(종류는 왼쪽 칸 색이 말한다). 세 언어 모두 같은 꼴이다.
export const debutHint = (line) => line.split(' · ').pop()

// 웨이브 특수 첫 등장 자막(lib/waveDebutNotice.js). 프레임 경로에는 아무것도 붙이지 않는다:
// 스폰 다리에서 첫 등장일 때만 깨어나 100ms 간격으로 줄을 넘기고, 리렌더는 자막이 바뀔 때뿐이다. 줄이 비면 타이머를 끈다.
export default function WaveDebutToast({ gameKey, hidden = false }) {
  const t = useT()
  const queueRef = useRef(null)
  const hiddenRef = useRef(hidden)
  hiddenRef.current = hidden
  const [notice, setNotice] = useState(null)
  const [busy, setBusy] = useState(false)

  // 판(gameKey)마다 새 장부. 이 판에서 본 종만 기억한다.
  useEffect(() => {
    const q = createWaveDebutQueue()
    queueRef.current = q
    setNotice(null)
    setBusy(false)
    return setWaveDebutListener((type, waveRole) => {
      const state = useGameStore.getState()
      if (noteWaveDebut(q, { type, waveRole, stageId: state.currentStageId, atMs: getRuntimeElapsedMs(state.elapsedMs) })) setBusy(true)
    })
  }, [gameKey])

  useEffect(() => {
    if (!busy) return undefined
    const q = queueRef.current
    let last = Date.now()
    const tick = () => {
      const now = Date.now()
      const dt = now - last
      last = now
      const current = advanceWaveDebut(q, dt, { blocked: hiddenRef.current || guideBandTaken(), nowMs: getRuntimeElapsedMs(useGameStore.getState().elapsedMs) })
      setNotice((prev) => (prev === current ? prev : current))
      if (isWaveDebutIdle(q)) setBusy(false)
    }
    tick()
    const timer = window.setInterval(tick, TICK_MS)
    return () => window.clearInterval(timer)
  }, [busy, gameKey])

  if (!notice || hidden) return null
  const info = waveDebutRoleInfo(notice.code)
  if (!info) return null
  return (
    <HudNotice
      key={`${gameKey}:${notice.type}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="wave-debut-toast"
      data-type={notice.type}
      data-role={info.key}
      className="wave-debut-in"
      lead={<span aria-hidden="true" className="hud-note-icon" data-icon="!" data-testid="wave-debut-dot" style={{ ...styles.dot, background: info.color }} />}
      title={getZombieTypeLabel(notice.type)}
      sub={debutHint(t(`waveDebut.role.${info.key}`, null, info.line))}
    >
      <style>{TOAST_CSS}</style>
    </HudNotice>
  )
}

const TOAST_CSS = `
@keyframes waveDebutLife { 0% { transform: translateY(-8px); opacity: 0 } 7%, 88% { transform: none; opacity: 1 } 100% { transform: none; opacity: 0 } }
.wave-debut-in { animation: waveDebutLife ${WAVE_DEBUT_SHOW_MS}ms ease-out both }
@media (prefers-reduced-motion: reduce) { .wave-debut-in { animation: none } }
`

// 자리·바탕은 HUD 안내 칸(HUD.jsx hud-notices)과 HudNotice가 정한다. 왼쪽 색 칸만 역할 색을 쓴다.
const styles = {
  dot: { flex: '0 0 auto', width: 26, height: 26, boxSizing: 'border-box', borderRadius: 5, display: 'grid', placeItems: 'center', color: uiPalette.ink, fontSize: 19, fontWeight: uiType.weightHeavy, lineHeight: 1 },
}
