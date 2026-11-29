import { useEffect, useRef, useState } from 'react'
import { enemyPool } from '../lib/refs.js'
import { enemyTypeFromCode } from '../lib/enemyEntityPool.js'
import { findLiveChiefInto } from '../lib/stageChiefContent.js'
import { useT } from '../lib/i18n.js'
import { uiShadows, uiType } from '../lib/uiStyle.js'

// 치프(중간보스) 등장 배너. 2026-11-29 Terry: "중간보스 체력게이지 화면 너무 많이 가리고 거슬리니까
// '중간보스 등장!' 이라고 1초만 알리고 게이지 별도로 그리지 말아라." — 예전 상단 이름표 + HP바(ChiefStatusBar)는 없앴다.
// 치프 머리 위 체력바는 일반 좀비와 같은 공용 미니 체력바(ZombieInstanceLayer)라 그대로 둔다.
// 살아 있는 치프가 새로 나타나면 화면 가운데 위쪽(top 28% — 상단 보스·투사체 경고(top 72) 아래, 플레이어 머리 위)에 1초 뜨고 사라진다. 터치를 막지 않는다.
// 풀(enemyPool)을 10Hz로 읽는다. 일시정지로 폴링이 멈췄다 돌아와도 같은 치프면 다시 뜨지 않는다(lastTypeRef 유지).
export const CHIEF_STATUS_POLL_MS = 100
export const CHIEF_BANNER_MS = 1000

export function chiefStatusView(pool, scratch) {
  const live = findLiveChiefInto(pool, scratch)
  if (live.index < 0 || !(live.maxHp > 0)) return null
  const type = enemyTypeFromCode(live.typeCode)
  if (!type) return null
  return { type, ratio: Math.max(0, Math.min(1, live.hp / live.maxHp)) }
}

export default function ChiefSpawnBanner({ phase, hidden = false }) {
  const t = useT()
  const [visible, setVisible] = useState(false)
  const scratchRef = useRef({ index: -1, typeCode: 0, hp: 0, maxHp: 0 })
  const lastTypeRef = useRef(null)
  const hideTimerRef = useRef(0)
  const active = phase === 'playing'
  useEffect(() => {
    if (!active) return undefined
    const read = () => {
      const type = chiefStatusView(enemyPool, scratchRef.current)?.type ?? null
      if (type && type !== lastTypeRef.current) {
        window.clearTimeout(hideTimerRef.current)
        setVisible(true)
        hideTimerRef.current = window.setTimeout(() => setVisible(false), CHIEF_BANNER_MS)
      }
      lastTypeRef.current = type
    }
    read()
    const timer = window.setInterval(read, CHIEF_STATUS_POLL_MS)
    return () => window.clearInterval(timer)
  }, [active])
  useEffect(() => () => window.clearTimeout(hideTimerRef.current), [])

  if (!active || hidden || !visible) return null
  return (
    <div data-testid="chief-spawn-banner" role="status" aria-live="polite" style={styles.banner}>
      {t('hud.chief.incoming')}
    </div>
  )
}

const styles = {
  banner: {
    position: 'absolute',
    top: '28%',
    left: '50%',
    transform: 'translateX(-50%)',
    maxWidth: 'calc(100% - 32px)',
    boxSizing: 'border-box',
    padding: '10px 18px',
    border: '2px solid #ffb347',
    borderRadius: 10,
    background: 'rgba(36, 18, 6, 0.9)',
    boxShadow: uiShadows.pressSmall,
    color: '#fff1d6',
    fontFamily: uiType.family,
    fontSize: 22,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1.2,
    textAlign: 'center',
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
  },
}
