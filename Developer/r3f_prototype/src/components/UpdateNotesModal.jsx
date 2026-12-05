import { useEffect, useRef } from 'react'
import { UPDATE_NOTES, UPDATE_NOTE_TAGS, countUpdateNoteItems, formatUpdateNoteDate, pickUpdateNoteText } from '../data/updateNotes.js'
import { sunnyPalette, uiType } from '../lib/uiStyle.js'
import { useLocale, useT } from '../lib/i18n.js'
import PopupMascotTitle from './PopupMascotTitle.jsx'

// 타이틀 "업데이트 노트" 시트 (Terry 2026-12-04 "예쁘게 만들어").
// 타이틀과 같은 손그림 학교 문구 톤: 칠판 머리 + 줄 공책 본문 + 테이프 붙은 날짜 쪽지 카드.
// 이 모듈은 TitleScreen이 버튼을 누를 때만 lazy로 불러온다(노트 본문이 커서 첫 화면 번들에 넣지 않는다).
// 저장소는 쓰지 않는다. 닫기: X 버튼, 바깥 어두운 곳 탭, Esc.
const P = sunnyPalette

const TAG_COLORS = {
  stage: '#bfe3c9',
  boss: '#f7b8aa',
  zombie: '#cfe6a6',
  weapon: '#ffd39a',
  balance: '#ddd5f3',
  outfit: '#f9c8dd',
  event: '#c3e2f6',
  ride: '#ffe68f',
  room: '#f1d7b6',
  mission: '#c6ecd9',
  ranking: '#ffdf9e',
  sound: '#d0e0ff',
  story: '#f2d3ef',
  ui: '#e2e8ee',
  perf: '#d3eff6',
  fix: '#e9e2d2',
}

// 16x16 선 아이콘(분필·연필 느낌의 둥근 끝). 이모지는 타이틀 톤과 맞지 않아 쓰지 않는다.
const TAG_ICON_PATHS = {
  stage: 'M4 14V2 M4 2.6h8l-2 3 2 3H4',
  boss: 'M2.5 12.5h11 M2.5 12.5 3.2 5l2.9 3L8 3.2 9.9 8l2.9-3 .7 7.5',
  zombie: 'M8 2a6 6 0 1 0 0 12A6 6 0 1 0 8 2 M4.8 6.2l1.8 1.8 M6.6 6.2 4.8 8 M10.6 6.6h.1 M5.4 11l1.3-.8 1.3.8 1.3-.8 1.3.8',
  weapon: 'M3 13l1-3.5 7-7 2.5 2.5-7 7z M9.8 3.7l2.5 2.5',
  balance: 'M8 2.5v11 M4.5 13.5h7 M3 4.8h10 M3 4.8 1.6 8.8h2.8z M13 4.8l-1.4 4h2.8z',
  outfit: 'M5.6 2.6 2 5l1.5 2.6L5 6.7v6.8h6V6.7l1.5.9L14 5l-3.6-2.4C9.9 3.7 9.1 4.3 8 4.3s-1.9-.6-2.4-1.7z',
  event: 'M8 1.5v13 M2.4 4.75l11.2 6.5 M2.4 11.25l11.2-6.5 M6.6 2.6 8 3.9l1.4-1.3 M6.6 13.4 8 12.1l1.4 1.3',
  ride: 'M2 11V8.6L3.6 5h8.8L14 8.6V11z M5 11.2a1.4 1.4 0 1 0 0 .1 M11 11.2a1.4 1.4 0 1 0 0 .1',
  room: 'M2.3 7.6 8 2.5l5.7 5.1 M4 6.4v7.1h8V6.4 M6.8 13.5V10h2.4v3.5',
  mission: 'M4.5 2.5h7A1.5 1.5 0 0 1 13 4v8.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12.5V4a1.5 1.5 0 0 1 1.5-1.5z M5.6 8.2l1.7 1.7 3.2-3.4',
  ranking: 'M5 2.5h6v3.6a3 3 0 0 1-6 0z M5 3.6H3.2a2 2 0 0 0 1.9 2.9 M11 3.6h1.8a2 2 0 0 1-1.9 2.9 M8 9.1v3 M5.5 13.5h5',
  sound: 'M6 12.2V3.6l7-1.6v8.4 M4.4 10.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2 M11.4 8.8a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 1 0 0-3.2',
  story: 'M2.5 3.2h11v7.2H7.6l-3 2.6v-2.6H2.5z',
  ui: 'M8 1.6 9.5 6.5l4.9 1.5-4.9 1.5L8 14.4 6.5 9.5 1.6 8l4.9-1.5z',
  perf: 'M9.2 1.5 3.6 9h4.2l-1 5.5L12.4 7H8.2z',
  fix: 'M10.4 2.3a3 3 0 0 0-3.2 4.1L2.6 11a1.4 1.4 0 0 0 2 2l4.6-4.6a3 3 0 0 0 4.1-3.2l-1.9 1.9-1.9-.4-.4-1.9z',
}

function TagIcon({ tag }) {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false" style={styles.tagIcon}>
      <path d={TAG_ICON_PATHS[tag] || TAG_ICON_PATHS.ui} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const SHEET_CSS = `
  @keyframes updateNotesSheetIn {
    from { opacity: 0; transform: translate3d(0, 18px, 0) rotate(0.6deg); }
    to { opacity: 1; transform: translate3d(0, 0, 0) rotate(0deg); }
  }
  @keyframes updateNotesScrimIn { from { opacity: 0; } to { opacity: 1; } }
  .update-notes-sheet { animation: updateNotesSheetIn 220ms cubic-bezier(.2,.8,.3,1) both; }
  .update-notes-scrim { animation: updateNotesScrimIn 160ms ease-out both; }
  .update-notes-close:focus-visible { outline: 3px solid ${P.orange}; outline-offset: 2px; }
  .update-notes-close:active { transform: translate3d(1px, 2px, 0) rotate(3deg) !important; box-shadow: 0 1px 0 ${P.line} !important; }
  .update-notes-scroll::-webkit-scrollbar { width: 6px; }
  .update-notes-scroll::-webkit-scrollbar-thumb { background: rgba(31,58,48,0.28); border-radius: 3px; }
  @media (prefers-reduced-motion: reduce) {
    .update-notes-sheet, .update-notes-scrim { animation: none; }
  }
`

export default function UpdateNotesModal({ onClose }) {
  const t = useT()
  const locale = useLocale() || 'ko'
  const closeRef = useRef(null)
  const totalItems = countUpdateNoteItems()
  // keep-all은 한국어 어절 단위 줄바꿈용. 일본어에 걸면 문장 끝까지 안 꺾여 「。」만 다음 줄로 떨어진다.
  const textBreak = locale === 'ko'
    ? { wordBreak: 'keep-all' }
    : { wordBreak: 'normal', lineBreak: 'strict' }

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true })
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div data-update-notes-layer style={styles.layer}>
      <style>{SHEET_CSS}</style>
      <button
        type="button"
        className="update-notes-scrim"
        data-update-notes-backdrop
        data-ui-sfx="close"
        tabIndex={-1}
        aria-label={t('updateNotes.closeBackdrop')}
        style={styles.scrim}
        onClick={onClose}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-notes-heading"
        className="update-notes-sheet"
        lang={locale}
        style={styles.sheet}
      >
        <header style={styles.header}>
          <span aria-hidden="true" style={styles.tape} />
          <div style={styles.headerText}>
            <h2 id="update-notes-heading" style={styles.heading}><PopupMascotTitle popup="updateNotes">{t('updateNotes.title')}</PopupMascotTitle></h2>
            <p style={styles.subheading}>{t('updateNotes.subtitle')}</p>
            <p style={styles.countLine}>{t('updateNotes.count', { batches: UPDATE_NOTES.length, count: totalItems })}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="update-notes-close"
            data-update-notes-close
            data-ui-sfx="close"
            aria-label={t('common.close')}
            style={styles.closeButton}
            onClick={onClose}
          >
            <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false">
              <path d="M3.5 3.5l9 9 M12.5 3.5l-9 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div aria-hidden="true" style={styles.chalkTray}>
          <span style={styles.chalkPiece} />
          <span style={{ ...styles.chalkPiece, ...styles.chalkPieceOrange }} />
        </div>

        <div className="update-notes-scroll" data-update-notes-scroll role="list" aria-label={t('updateNotes.listAria')} style={styles.scroll}>
          {UPDATE_NOTES.map((batch, index) => (
            <article key={batch.date} role="listitem" data-update-note-batch={batch.date} style={styles.card}>
              <div style={styles.cardTop}>
                <time dateTime={batch.date} style={{ ...styles.dateTag, transform: `rotate(${index % 2 ? 1.8 : -2}deg)` }}>
                  {formatUpdateNoteDate(batch.date, locale)}
                </time>
                {index === 0 && <span data-update-notes-new style={styles.newBadge}>{t('updateNotes.new')}</span>}
              </div>
              <h3 style={{ ...styles.cardTitle, ...textBreak }}>{pickUpdateNoteText(batch.title, locale)}</h3>
              <ul style={styles.list}>
                {batch.items.map((item, itemIndex) => (
                  <li key={itemIndex} style={styles.item}>
                    <span style={styles.tagCell}>
                      <span style={{ ...styles.tag, background: TAG_COLORS[item.tag] || TAG_COLORS.ui }}>
                        <TagIcon tag={item.tag} />
                        <span>{pickUpdateNoteText(UPDATE_NOTE_TAGS[item.tag], locale)}</span>
                      </span>
                    </span>
                    <span style={{ ...styles.cell, ...styles.itemText, ...textBreak }}>{pickUpdateNoteText(item, locale)}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
          <div aria-hidden="true" style={styles.endMark}>
            <span style={styles.endLine} />
            <span style={styles.endDot} />
            <span style={styles.endLine} />
          </div>
        </div>
      </section>
    </div>
  )
}

const styles = {
  layer: {
    position: 'absolute',
    inset: 0,
    zIndex: 8,
    fontFamily: uiType.family,
  },
  scrim: {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    border: 0,
    padding: 0,
    background: 'rgba(16,30,24,0.52)',
    backdropFilter: 'blur(2px)',
    WebkitBackdropFilter: 'blur(2px)',
    cursor: 'pointer',
  },
  sheet: {
    position: 'absolute',
    // 위쪽에 바깥(어두운 곳) 띠를 넉넉히 남겨 폰에서도 탭해서 닫기 쉽다.
    top: 'max(64px, calc(env(safe-area-inset-top, 0px) + 56px))',
    bottom: 'max(16px, calc(env(safe-area-inset-bottom, 0px) + 10px))',
    left: 'max(12px, calc(env(safe-area-inset-left, 0px) + 10px))',
    right: 'max(12px, calc(env(safe-area-inset-right, 0px) + 10px))',
    maxWidth: 460,
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    border: `3px solid ${P.line}`,
    borderRadius: 10,
    background: P.cream,
    boxShadow: `4px 6px 0 ${P.line}`,
    color: P.line,
    overflow: 'hidden',
  },
  header: {
    position: 'relative',
    flex: '0 0 auto',
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
    padding: '16px 12px 12px 16px',
    background: P.chalkboard,
    color: P.cream,
    borderBottom: `3px solid ${P.line}`,
  },
  tape: {
    position: 'absolute',
    top: -6,
    left: '50%',
    width: 58,
    height: 16,
    marginLeft: -29,
    background: 'rgba(159,216,242,0.78)',
    border: '1.5px solid rgba(31,58,48,0.35)',
    transform: 'rotate(-4deg)',
    pointerEvents: 'none',
  },
  headerText: {
    flex: '1 1 auto',
    minWidth: 0,
  },
  heading: {
    margin: 0,
    color: P.cream,
    fontSize: 24,
    lineHeight: 1.1,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0,
    textShadow: '0 1px 0 rgba(31,58,48,0.55)',
  },
  subheading: {
    margin: '5px 0 0',
    color: P.orange,
    fontSize: 13,
    lineHeight: 1.3,
    fontWeight: uiType.weightStrong,
  },
  countLine: {
    margin: '3px 0 0',
    color: 'rgba(251,241,218,0.82)',
    fontSize: 12,
    lineHeight: 1.3,
    fontWeight: uiType.weightStrong,
  },
  closeButton: {
    flex: '0 0 auto',
    width: 44,
    height: 44,
    display: 'grid',
    placeItems: 'center',
    padding: 0,
    border: `2px solid ${P.line}`,
    borderRadius: 8,
    background: P.cream,
    color: P.line,
    boxShadow: `2px 3px 0 ${P.line}`,
    transform: 'rotate(3deg)',
    cursor: 'pointer',
    touchAction: 'manipulation',
  },
  chalkTray: {
    position: 'relative',
    flex: '0 0 auto',
    height: 6,
    background: '#d9c9a3',
    borderBottom: `2px solid ${P.line}`,
  },
  chalkPiece: {
    position: 'absolute',
    left: '16%',
    top: -4,
    width: 18,
    height: 5,
    border: `1.5px solid ${P.line}`,
    borderRadius: 2,
    background: P.cream,
    transform: 'rotate(-6deg)',
  },
  chalkPieceOrange: {
    left: 'auto',
    right: '20%',
    width: 12,
    background: P.orange,
    transform: 'rotate(4deg)',
  },
  // 줄 공책: 옅은 가로줄 + 왼쪽 빨간 여백선. 스크롤은 이 상자 안에서만(overscroll contain).
  scroll: {
    flex: '1 1 auto',
    minHeight: 0,
    overflowY: 'auto',
    overflowX: 'hidden',
    overscrollBehavior: 'contain',
    WebkitOverflowScrolling: 'touch',
    touchAction: 'pan-y',
    padding: '16px 12px calc(env(safe-area-inset-bottom, 0px) + 18px) 18px',
    backgroundColor: P.cream,
    backgroundImage: [
      'linear-gradient(90deg, transparent 9px, rgba(192,57,43,0.28) 9px, rgba(192,57,43,0.28) 10.5px, transparent 10.5px)',
      'repeating-linear-gradient(180deg, transparent 0, transparent 27px, rgba(47,91,72,0.09) 27px, rgba(47,91,72,0.09) 28px)',
    ].join(', '),
    backgroundAttachment: 'local',
  },
  card: {
    position: 'relative',
    marginBottom: 16,
    padding: '10px 12px 12px',
    border: `2px solid ${P.line}`,
    borderRadius: 7,
    background: '#fffaf0',
    boxShadow: `2px 3px 0 ${P.line}`,
  },
  cardTop: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginTop: -2,
  },
  dateTag: {
    display: 'inline-block',
    padding: '3px 9px 4px',
    border: `2px solid ${P.line}`,
    borderRadius: 4,
    background: P.orange,
    color: P.line,
    fontSize: 12,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    fontVariantNumeric: 'tabular-nums',
    boxShadow: `1px 2px 0 ${P.line}`,
  },
  newBadge: {
    display: 'inline-block',
    padding: '3px 7px',
    border: `2px solid ${P.line}`,
    borderRadius: 999,
    background: P.red,
    color: P.cream,
    fontSize: 10.5,
    lineHeight: 1,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0.6,
    transform: 'rotate(6deg)',
  },
  cardTitle: {
    margin: '9px 0 8px',
    color: P.line,
    fontSize: 17,
    lineHeight: 1.3,
    fontWeight: uiType.weightHeavy,
    letterSpacing: 0,
    overflowWrap: 'anywhere',
  },
  // 카드마다 한 격자: 왼쪽 칸 = 가장 넓은 꼬리표 폭, 본문은 모두 같은 세로줄에서 시작한다.
  list: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
    display: 'grid',
    gridTemplateColumns: 'max-content minmax(0, 1fr)',
    columnGap: 8,
  },
  item: {
    display: 'contents',
  },
  cell: {
    padding: '8px 0',
    borderTop: '1.5px dashed rgba(31,58,48,0.18)',
  },
  tagCell: {
    padding: '8px 0',
    borderTop: '1.5px dashed rgba(31,58,48,0.18)',
    display: 'flex',
    alignItems: 'flex-start',
  },
  tag: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    marginTop: 1,
    padding: '3px 7px 3px 5px',
    border: `1.5px solid ${P.line}`,
    borderRadius: 999,
    color: P.line,
    fontSize: 10.5,
    lineHeight: 1.1,
    fontWeight: uiType.weightHeavy,
    whiteSpace: 'nowrap',
  },
  tagIcon: {
    display: 'block',
    flex: '0 0 auto',
  },
  itemText: {
    color: '#28443a',
    fontSize: 14,
    lineHeight: 1.5,
    fontWeight: 600,
    overflowWrap: 'anywhere',
  },
  endMark: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: '2px 0 4px',
  },
  endLine: {
    width: 40,
    height: 0,
    borderTop: '2px dashed rgba(31,58,48,0.3)',
  },
  endDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    background: P.orange,
    border: `1.5px solid ${P.line}`,
  },
}
