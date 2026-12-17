import { useEffect, useState } from 'react'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { getPressureCauldronHazardVisual } from '../lib/stage4PressureCauldronHazard.js'
import { useT } from '../lib/i18n.js'
import HudNotice from './HudNotice.jsx'

function guideKind(elapsedMs, stageId, phase, bossDefeated, escapePortalActive) {
  if (stageId !== 'stage4' || phase !== 'playing' || !Number.isFinite(elapsedMs) || elapsedMs < 0) return null
  const { boiling, bursting } = getPressureCauldronHazardVisual(elapsedMs, stageId, phase)
  if (bursting) return 'burst'
  if (boiling) return 'warning'
  if (elapsedMs < 3000) return 'orientation'
  if (elapsedMs < 6000) return 'orientationSouth'
  if (elapsedMs < 9000) return 'markers'
  if (elapsedMs < 12000) return 'soupMarkers'
  if (bossDefeated) return escapePortalActive ? 'escape' : 'bossDefeated'
  return null
}

// Supplemental copy only. The world/hazard visuals, input and simulation are
// independent of this component. HUD passes its existing higher-priority state.
export default function Stage4HazardGuide({ stageId, phase, gameKey, hidden = false, bossDefeated = false, escapePortalActive = false }) {
  const t = useT()
  const [, setKind] = useState(null)
  useEffect(() => {
    if (hidden || stageId !== 'stage4' || phase !== 'playing') return undefined
    const refresh = () => setKind(guideKind(getRuntimeElapsedMs(), stageId, phase, bossDefeated, escapePortalActive))
    refresh()
    // HUD snapshots are throttled; read the real game clock so a 250ms burst
    // cannot become a stale full-second warning. No wall-clock lifetime timer.
    const timer = window.setInterval(refresh, 50)
    return () => window.clearInterval(timer)
  }, [bossDefeated, escapePortalActive, gameKey, hidden, phase, stageId])

  const kind = guideKind(getRuntimeElapsedMs(), stageId, phase, bossDefeated, escapePortalActive)
  if (hidden || !kind) return null
  return (
    <HudNotice
      data-testid="stage4-hazard-guide"
      data-kind={kind}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      tone={kind === 'warning' || kind === 'burst' ? 'danger' : 'info'}
      title={t(`stage4Guide.${kind}`)}
      style={guideStyle}
    />
  )
}

// 자리·바탕은 HUD 안내 칸과 HudNotice가 정한다. 문장이 길어 글자만 한 단계 작게 쓴다(320px 폭에서 두 줄).
const guideStyle = { fontSize: 14, lineHeight: 1.25 }
