import { NOTICE_TONES, noticeBox } from '../lib/hudLayout.js'
import { uiPalette, uiType } from '../lib/uiStyle.js'

// 플레이 중 모든 안내·경고가 쓰는 한 가지 모양: 초록 판 + 왼쪽 색 칸(아이콘 또는 남은 초) + 굵은 흰 글자.
// 아이콘 글자는 CSS ::before(HUD.jsx의 .hud-note-icon)로 그려 읽어 주는 글자(textContent)에 섞이지 않는다.
export default function HudNotice({ tone = 'info', icon = '!', lead = null, count = null, title, sub = null, className = '', style, children, ...rest }) {
  const toneColor = NOTICE_TONES[tone] ?? NOTICE_TONES.info
  return (
    <div {...rest} className={`hud-note${className ? ` ${className}` : ''}`} style={{ ...noticeBox, ...(count != null ? styles.countBox : null), ...style }}>
      {count != null
        ? <span {...count.props} style={{ ...styles.count, background: toneColor }}>{count.value}</span>
        : lead ?? <span aria-hidden="true" className="hud-note-icon" data-icon={icon} style={{ ...styles.icon, background: toneColor }} />}
      <span style={styles.col}>
        <span style={styles.title}>{title}</span>
        {sub != null && <span style={styles.sub}>{sub}</span>}
      </span>
      {children}
    </div>
  )
}

const tile = {
  flex: '0 0 auto',
  boxSizing: 'border-box',
  display: 'grid',
  placeItems: 'center',
  borderRadius: 5,
  color: uiPalette.ink,
  fontFamily: uiType.numeric,
  fontWeight: uiType.weightHeavy,
  lineHeight: 1,
}

const styles = {
  countBox: { gap: 11, padding: '5px 16px 5px 5px', fontSize: 21 },
  icon: { ...tile, width: 24, height: 24, fontSize: 17 },
  count: { ...tile, minWidth: 44, height: 44, fontSize: 34 },
  col: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 0 },
  title: { maxWidth: '100%' },
  sub: { maxWidth: '100%', fontSize: 13, fontWeight: 800, color: '#e6ecd9' },
}
