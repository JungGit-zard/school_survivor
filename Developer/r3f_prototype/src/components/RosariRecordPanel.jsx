// 로자리의 방 기록 선반 패널(2026-11-29). 로자리가 기록 선반 앞에 가면 열린다.
// 화면만 그린다 — 기록을 읽거나 저장하지 않는다. records는 방(RosariRoom.jsx, threemini 소관)이 넘긴다.
// 겉모습·배치·닫기·모바일 동작은 라디오 패널(RosariRadioPanel.jsx)과 같다:
//   sheet='bottom' — 세로 화면(또는 폭 < 560px): 아래쪽 시트, 높이 ≤ 40%라 로자리가 위에 보인다.
//   sheet='side'   — 가로 화면: 오른쪽 위 패널.
//
// Props
//   open    — 패널 표시 여부
//   onClose — 닫기(× 버튼, Escape)
//   records — { stagesCleared: number[], bossesDefeated: string[], bestScore: number }
//             stagesCleared는 스테이지 번호(1~7), bossesDefeated는 보스 종류 ID('B01' 등).
//             편의상 bossesDefeated에 'stage3' 같은 스테이지 ID를 넣어도 그 스테이지 보스로 본다.
//   sheet   — 'bottom' | 'side' (getRosariRoomLayout(size).wardrobeSheet를 그대로 넘기면 된다)
// 스테이지는 방 기록 줄(ROOM_RECORD_STAGE_IDS = 공개 스테이지 S1~S7)이 보인다. 초안(S8~10)은 숨긴다.
import { ROOM_RECORD_STAGE_IDS, getStageBossType } from '../lib/stageConfig.js'
import { getZombieTypeLabel } from '../lib/zombieEncyclopedia.js'
import { useT } from '../lib/i18n.js'
import PopupMascotTitle from './PopupMascotTitle.jsx'

const stageNumberOf = (stageId) => Number(String(stageId).replace(/\D/g, ''))

export function getRecordShelfRows(records) {
  const cleared = new Set((records?.stagesCleared ?? []).map(Number))
  const defeated = new Set(records?.bossesDefeated ?? [])
  const stages = ROOM_RECORD_STAGE_IDS.map((stageId) => {
    const bossType = getStageBossType(stageId)
    return {
      stageId,
      number: stageNumberOf(stageId),
      cleared: cleared.has(stageNumberOf(stageId)),
      bossType,
      bossDefeated: defeated.has(bossType) || defeated.has(stageId),
    }
  })
  const bestScore = Math.max(0, Math.floor(Number(records?.bestScore) || 0))
  return { stages, bosses: stages.filter((stage) => stage.bossDefeated), bestScore }
}

function TrophyIcon({ cleared }) {
  const fill = cleared ? '#f6c344' : '#cdbfc9'
  const stroke = cleared ? '#7c416e' : '#a996a4'
  return (
    <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" style={{ flexShrink: 0 }}>
      <path d="M9 4h14v7a7 7 0 0 1-14 0z" fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
      <path d="M9 7H5v2a4 4 0 0 0 4 4M23 7h4v2a4 4 0 0 1-4 4" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <path d="M14 18h4v5h-4z" fill={fill} stroke={stroke} strokeWidth="2" />
      <path d="M10 24h12v4H10z" fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
      {cleared && <path d="M13 8l2 1.6L19 6" fill="none" stroke="#fff7e6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

function RecordBody({ onClose, records, sheet }) {
  const t = useT()
  const { stages, bosses, bestScore } = getRecordShelfRows(records)

  return (
    <section
      role="dialog"
      aria-label={t('roomRecord.dialogAria')}
      data-room-record-panel
      data-room-record-sheet={sheet}
      style={sheet === 'bottom' ? styles.sheet : styles.side}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // 방의 Escape(타이틀로 돌아가기)까지 가지 않게 여기서 멈춘다.
        event.preventDefault()
        event.stopPropagation()
        onClose?.()
      }}
    >
      <div style={styles.header}>
        <h2 style={styles.title}><PopupMascotTitle popup="roomRecord">{t('roomRecord.title')}</PopupMascotTitle></h2>
        <button autoFocus type="button" data-room-record-close aria-label={t('roomRecord.closeAria')} style={styles.closeButton} onClick={onClose}>×</button>
      </div>
      <div data-room-record-scroll style={styles.scroll}>
        <p data-room-record-best style={styles.best}>
          <span style={styles.bestLabel}>{t('roomRecord.bestScore')}</span>
          <span style={styles.bestValue}>{t('roomRecord.score', { score: bestScore.toLocaleString('en-US') })}</span>
        </p>

        <h3 style={styles.sectionTitle}>{t('roomRecord.stagesTitle')}</h3>
        <ol aria-label={t('roomRecord.stagesTitle')} style={styles.trophies}>
          {stages.map((stage) => (
            <li
              key={stage.stageId}
              data-room-record-stage={stage.stageId}
              data-room-record-trophy={stage.cleared ? 'cleared' : 'locked'}
              style={stage.cleared ? styles.trophyCleared : styles.trophyLocked}
            >
              <TrophyIcon cleared={stage.cleared} />
              <span style={styles.trophyCopy}>
                <span style={styles.stageLabel}>Stage {stage.number}</span>
                <span style={styles.stageStatus}>{t(stage.cleared ? 'roomRecord.stageCleared' : 'roomRecord.stageLocked')}</span>
              </span>
            </li>
          ))}
        </ol>

        <h3 style={styles.sectionTitle}>{t('roomRecord.bossesTitle')}</h3>
        {bosses.length === 0 ? (
          <p data-room-record-bosses-empty style={styles.empty}>{t('roomRecord.bossesEmpty')}</p>
        ) : (
          <ul aria-label={t('roomRecord.bossesTitle')} style={styles.bosses}>
            {bosses.map((stage) => (
              <li key={stage.bossType} data-room-record-boss={stage.bossType} style={styles.boss}>
                <span style={styles.bossStage}>Stage {stage.number}</span>
                <span style={styles.bossName}>{getZombieTypeLabel(stage.bossType)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

export default function RosariRecordPanel({ open, onClose, records, sheet = 'bottom' }) {
  if (!open) return null
  return <RecordBody onClose={onClose} records={records} sheet={sheet === 'side' ? 'side' : 'bottom'} />
}

// 방 하단 레일의 "기록 보기" 버튼(라디오·옷장 버튼과 같은 모양). 선반 근처이거나 패널이 열려 있을 때만 누를 수 있다.
export function RosariRecordButton({ near, open, onToggle, buttonRef }) {
  const t = useT()
  const enabled = Boolean(open || near)
  return (
    <button
      ref={buttonRef}
      type="button"
      data-room-record-open
      aria-expanded={Boolean(open)}
      disabled={!enabled}
      style={enabled ? styles.openButton : styles.openButtonDisabled}
      onClick={onToggle}
    >
      {t(open ? 'roomRecord.closeButton' : 'roomRecord.openButton')}
    </button>
  )
}

// 패널 겉모습은 RosariRadioPanel.jsx의 panel과 같은 값이다(방 안 패널끼리 맞춘다).
const panel = {
  border: '3px solid #8a4a73',
  borderRadius: 18,
  background: 'rgba(255,247,230,0.9)',
  boxShadow: '0 10px 0 rgba(85,45,75,0.22), 0 18px 32px rgba(70,35,72,0.25)',
  color: '#5f2d58',
  position: 'absolute',
  zIndex: 4,
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  padding: 6,
  touchAction: 'pan-y',
}
const press = { minHeight: 44, cursor: 'pointer', touchAction: 'manipulation', userSelect: 'none', boxSizing: 'border-box' }
const trophyBase = { minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, padding: '4px 6px', borderRadius: 12, boxSizing: 'border-box' }

const styles = {
  sheet: { ...panel, left: 4, right: 4, bottom: 4, maxHeight: '40%' },
  side: { ...panel, top: 4, right: 4, width: 'min(292px, calc(100% - 8px))', maxHeight: 'calc(100% - 8px)' },
  header: { display: 'flex', flexShrink: 0, alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 },
  title: { margin: 0, fontSize: 24, lineHeight: 1, fontWeight: 1000 },
  closeButton: { ...press, minWidth: 44, flexShrink: 0, border: '3px solid #7c416e', borderRadius: 999, background: '#fff3cd', color: '#4e2449', fontSize: 24, fontWeight: 1000 },
  scroll: { minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', touchAction: 'pan-y' },
  best: { margin: '0 0 6px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', padding: '6px 10px', border: '3px solid #7c416e', borderRadius: 14, background: '#ffacd0', color: '#4e2449' },
  bestLabel: { fontSize: 14, fontWeight: 1000 },
  bestValue: { fontSize: 22, fontWeight: 1000, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' },
  sectionTitle: { margin: '2px 0 4px', fontSize: 14, fontWeight: 1000, lineHeight: 1.2 },
  trophies: { margin: '0 0 6px', padding: 0, listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4 },
  trophyCleared: { ...trophyBase, border: '3px solid #7c416e', background: '#fff3cd', color: '#4e2449' },
  trophyLocked: { ...trophyBase, border: '2px dashed #b991ab', background: '#f3ecf0', color: '#7d6478' },
  trophyCopy: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 },
  stageLabel: { fontSize: 13, fontWeight: 1000, lineHeight: 1.2, whiteSpace: 'nowrap' },
  stageStatus: { fontSize: 11, fontWeight: 800, lineHeight: 1.2, overflowWrap: 'anywhere' },
  bosses: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 4 },
  boss: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', border: '2px solid #b991ab', borderRadius: 12, background: '#fff7fb', color: '#5f2d58' },
  bossStage: { flexShrink: 0, fontSize: 11, fontWeight: 1000, padding: '1px 6px', borderRadius: 999, background: '#fff3cd', whiteSpace: 'nowrap' },
  bossName: { minWidth: 0, fontSize: 15, fontWeight: 1000, lineHeight: 1.2, overflowWrap: 'anywhere' },
  empty: { margin: 0, padding: '6px 8px', fontSize: 13, fontWeight: 800, color: '#6d4f66' },
  openButton: { ...press, width: '100%', border: '3px solid #7c416e', borderRadius: 14, background: '#ffacd0', color: '#4e2449', fontWeight: 1000 },
  openButtonDisabled: { ...press, width: '100%', border: '3px solid #b991ab', borderRadius: 14, background: '#eadfe7', color: '#8b7286', fontWeight: 900, cursor: 'not-allowed' },
}
