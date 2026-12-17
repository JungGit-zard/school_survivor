import { useEffect, useState } from 'react'
import { isBossType } from '../lib/burstEvents.js'
import { HUD_PLATE } from '../lib/hudLayout.js'
import { useT } from '../lib/i18n.js'
import { enemyBodies } from '../lib/refs.js'
import { uiBorders, uiPalette, uiShadows, uiType } from '../lib/uiStyle.js'
import { getZombieTypeLabel } from '../lib/zombieEncyclopedia.js'

// 스테이지 보스 체력 줄(2026-12-18 uimini). 보스가 살아 있는 동안만 상단 띠 아랫변에 붙은 얇은 꼬리표(20px)로 뜬다.
// 중간보스(치프)는 여전히 게이지가 없다(2026-11-29 Terry: "중간보스 체력게이지 ... 별도로 그리지 말아라") — isBossType이 치프에 false다.
// 보스 상태를 읽기만 한다: enemyBodies의 몸에서 체력 비율을 150ms마다 읽고, 보이는 값(%)이 바뀔 때만 다시 그린다.
export const STAGE_BOSS_BAR_POLL_MS = 150

// 살아 있는 스테이지 보스 하나(더블 보스면 체력이 더 많이 남은 쪽). 마틸다는 B01 몸을 쓰지만 보스가 아니다.
export function readStageBoss(bodies) {
  let type = null
  let ratio = 0
  for (const body of bodies.values()) {
    if (!body || body._enemyDead || body._isMatilda === true || !isBossType(body._enemyType)) continue
    const r = body._enemyHpRatio?.()
    if (!(r > 0) || r <= ratio) continue
    type = body._enemyType
    ratio = r
  }
  return type ? { type, pct: Math.min(100, Math.max(1, Math.ceil(ratio * 100))) } : null
}

export default function StageBossBar({ phase, bossSpawned, gameKey, hidden = false }) {
  const t = useT()
  const [boss, setBoss] = useState(null)

  useEffect(() => { setBoss(null) }, [gameKey])

  useEffect(() => {
    if (phase !== 'playing' || !bossSpawned) return undefined
    const read = () => {
      const next = readStageBoss(enemyBodies)
      setBoss((prev) => (prev?.type === next?.type && prev?.pct === next?.pct ? prev : next))
    }
    read()
    const timer = window.setInterval(read, STAGE_BOSS_BAR_POLL_MS)
    return () => window.clearInterval(timer)
  }, [phase, bossSpawned, gameKey])

  if (!boss || !bossSpawned || hidden) return null
  const name = getZombieTypeLabel(boss.type)
  return (
    <div data-testid="stage-boss-bar" className="hud-boss-bar" data-type={boss.type} role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={boss.pct} style={styles.root}>
      <span aria-hidden="true" style={styles.tag}>{t('hud.bossTag')}</span>
      <span style={styles.track}>
        <span aria-hidden="true" style={{ ...styles.fill, ...styles.lost, transform: `scaleX(${boss.pct / 100})` }} />
        <span data-testid="stage-boss-bar-fill" style={{ ...styles.fill, transform: `scaleX(${boss.pct / 100})` }} />
        <span style={{ ...styles.name, fontSize: name.length > 18 ? 11 : 13 }}>{name}</span>
        <span style={styles.pct}>{boss.pct}%</span>
      </span>
    </div>
  )
}

const textEdge = `0 1px 0 ${uiPalette.ink}, 0 -1px 0 ${uiPalette.ink}, 1px 0 0 ${uiPalette.ink}, -1px 0 0 ${uiPalette.ink}, 0 2px 2px ${uiPalette.ink}`

const styles = {
  root: {
    boxSizing: 'border-box',
    flex: '0 0 auto',
    width: 250,
    maxWidth: '100%',
    height: 22,
    marginTop: -2, // 띠의 아래 테두리와 겹쳐 한 덩어리로 보인다
    display: 'flex',
    border: uiBorders.strong,
    borderRadius: '0 0 8px 8px',
    overflow: 'hidden',
    background: HUD_PLATE,
    boxShadow: uiShadows.pressSmall,
    fontFamily: uiType.family,
    fontWeight: uiType.weightHeavy,
    lineHeight: 1,
    whiteSpace: 'nowrap',
    pointerEvents: 'none',
    userSelect: 'none',
  },
  tag: {
    flex: '0 0 auto', display: 'grid', placeItems: 'center', minWidth: 36, boxSizing: 'border-box', padding: '0 5px',
    background: '#ffb340', color: uiPalette.ink, borderRight: uiBorders.strong, fontSize: 12,
  },
  track: { position: 'relative', flex: '1 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: 2, padding: '0 5px 0 2px', background: '#33130f' },
  fill: {
    position: 'absolute', inset: 0, transformOrigin: 'left center', transition: 'transform 0.15s linear',
    background: 'linear-gradient(180deg, #ff7a3c 0%, #e0461c 55%, #b93412 100%)',
  },
  // 깎인 만큼 밝게 남았다가 뒤따라 줄어든다 — 맞은 것이 보인다.
  lost: { background: '#ffe9b0', transition: 'transform 0.45s ease-out 0.2s' },
  name: { position: 'relative', flex: '1 1 auto', minWidth: 0, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', padding: '2px 0', color: '#ffffff', textShadow: textEdge },
  pct: { position: 'relative', flex: '0 0 auto', minWidth: 30, textAlign: 'right', color: '#ffffff', fontFamily: uiType.numeric, fontSize: 12, fontVariantNumeric: 'tabular-nums', textShadow: textEdge },
}
