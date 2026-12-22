import { useMemo, useEffect, useState } from 'react'
import { useAuthStore } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'
import {
  createRankingRows,
  formatRankScore,
  formatSurvivalTime,
  formatLastPlayedAt,
  loadLocalRankingEntries,
  buildLocalPlayerRankingEntry,
  buildThisRunEntry,
  RANKING_LIMIT,
} from '../lib/userRanking.js'
import { displaySeasonName, fetchMyRankingEntry, isFirebaseRankingConfigured, subscribeGlobalRanking } from '../lib/firebaseRanking.js'
import { isQaAppBuild, isTestSession, TEST_RANKING_NOTE } from '../lib/testSession.js'
import { getRankingUser } from '../lib/guestRankingIdentity.js'
import { displayNickname } from '../lib/userNickname.js'
import { load as loadPlayerRecords } from '../lib/playerRecords.js'
import { isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { t as translate, useT } from '../lib/i18n.js'
import RankingWindowTabs, { RANKING_WINDOWS } from './RankingWindowTabs.jsx'
import PopupMascotTitle from './PopupMascotTitle.jsx'
import { useEscapeToClose } from '../lib/useEscapeToClose.js'
import { isLongUnspaced } from '../lib/unspacedTitle.js'

const ROW_COLUMNS = '56px minmax(0, 1fr) auto'

const panelTone = {
  navy: '#18372f',
  sky: '#59c7ff',
  amber: '#f7d17e',
  green: '#7ee4c8',
  violet: '#b996ff',
  ink: '#050209',
  paper: '#fff8e8',
}

export default function UserRanking({ onBack, entries }) {
  const t = useT()
  useEscapeToClose(onBack)
  const user = useAuthStore((s) => s.user)
  const authStatus = useAuthStore((s) => s.status)
  const progressStatus = useAuthStore((s) => s.progressStatus)
  const retryProgress = useAuthStore((s) => s.retryCloudProgress)
  const submission = useGameStore((s) => s.rankingSubmission)
  const retrySubmission = useGameStore((s) => s.retryRankingSubmission)
  const [activeWindow, setActiveWindow] = useState('allTime')
  const [readErrors, setReadErrors] = useState({})
  const [readRevision, setReadRevision] = useState(0)
  const [cloudBoards, setCloudBoards] = useState({ allTime: null, daily: null, weekly: null })
  const localRecords = useMemo(() => isFirebaseProgressHydrated() ? loadPlayerRecords() : {}, [user, progressStatus])

  const localEntry = useMemo(() => buildLocalPlayerRankingEntry(localRecords, user ?? {}), [localRecords, user])
  // Guests have no hydrated account records (localRecords is {}), so they always saw "0판" however
  // many runs they played. Fall back to this session's run count; hydrated accounts keep their total.
  const sessionRunCount = useGameStore((s) => s.sessionRunCount ?? 0)
  const totalRuns = localRecords.totalRuns ?? sessionRunCount
  const bestScore = localEntry?.score ?? 0
  const progressKnown = !user || (progressStatus === 'ready' && isFirebaseProgressHydrated(user))
  const unknownProgress = t(progressStatus === 'error' ? 'ranking.progressFailed' : 'ranking.progressLoading')

  useEffect(() => {
    if (!isFirebaseRankingConfigured()) return
    let closed = false
    setCloudBoards({ allTime: null, daily: null, weekly: null })
    setReadErrors({})
    const subscribe = (window) => subscribeGlobalRanking(window, (rows) => {
      if (closed) return
      setCloudBoards((boards) => ({ ...boards, [window]: rows }))
      setReadErrors(errors => ({ ...errors, [window]: false }))
    }, { limit: RANKING_LIMIT, onError: () => { if (!closed) setReadErrors(errors => ({ ...errors, [window]: true })) } })
    const unsubscribeAllTime = subscribe('allTime')
    const unsubscribeDaily = subscribe('daily')
    const unsubscribeWeekly = subscribe('weekly')
    const reconnect = () => setReadRevision(value => value + 1)
    window.addEventListener('online', reconnect)
    return () => {
      closed = true
      window.removeEventListener('online', reconnect)
      unsubscribeAllTime()
      unsubscribeDaily()
      unsubscribeWeekly()
    }
  }, [readRevision, user?.uid, authStatus])

  const rankingEntries = useMemo(() => {
    const providedEntries = Array.isArray(entries) ? entries : entries?.[activeWindow]
    if (providedEntries) return providedEntries
    const cloudEntries = cloudBoards[activeWindow]
    if (cloudEntries !== null) return cloudEntries
    return isFirebaseRankingConfigured() || !isFirebaseProgressHydrated() ? [] : loadLocalRankingEntries(user ?? {})
  }, [entries, activeWindow, cloudBoards, user])

  const suppliedRows = Array.isArray(entries) || Array.isArray(entries?.[activeWindow])
  const reading = !suppliedRows && isFirebaseRankingConfigured() && cloudBoards[activeWindow] === null && !readErrors[activeWindow]

  // 보드는 상위 RANKING_LIMIT개만 그린다. 0점(입장 등록)이 대부분이라 본인 엔트리가 잘려도 "내 기록" 줄로 보인다.
  const [myEntry, setMyEntry] = useState(null)
  useEffect(() => {
    if (suppliedRows) return undefined
    let active = true
    setMyEntry(null)
    // 테스트 세션: 로그인 안 한 상태에서 내 기록을 읽으려면 익명 계정을 만들어야 한다 — 읽지 않는다.
    if (!user?.uid && isTestSession()) return () => { active = false }
    void (async () => {
      try {
        const rankingUser = user?.uid ? user : await getRankingUser(null)
        const entry = await fetchMyRankingEntry(rankingUser, activeWindow, null)
        if (active) setMyEntry(entry ?? null)
      } catch {
        // 내 기록 읽기 실패는 보드 표시를 막지 않는다.
      }
    })()
    return () => { active = false }
  }, [suppliedRows, activeWindow, user?.uid, submission])
  const rows = useMemo(() => createRankingRows(rankingEntries, RANKING_LIMIT, { ownUid: myEntry?.uid || user?.uid || '' }), [rankingEntries, myEntry?.uid, user?.uid])
  const myRow = useMemo(() => {
    if (!myEntry || rows.some((row) => !row.empty && row.uid === myEntry.uid)) return null
    return { ...createRankingRows([{ ...myEntry, local: true }], 1)[0], rankLabel: t('ranking.myRow') }
  }, [myEntry, rows, t])
  const ownSubmission = useMemo(() => (submission?.uid && (user?.uid ? submission.uid !== user.uid : !submission.anonymous) ? null : submission), [submission, user?.uid])
  const notice = useMemo(() => buildSubmitNotice(ownSubmission, activeWindow), [ownSubmission, activeWindow])
  // 방금 끝난 판이 이 창의 내 최고를 못 넘었으면 보드에는 옛 최고만 있다 — 이번 점수를 따로 보여 준다.
  const thisRunRow = useMemo(() => {
    const entry = buildThisRunEntry(ownSubmission, activeWindow, myEntry?.displayName ?? user?.displayName ?? '')
    const row = entry && createRankingRows([entry], 1)[0]
    return row && !row.empty ? { ...row, rankLabel: t('ranking.thisRun') } : null
  }, [ownSubmission, activeWindow, myEntry, user?.displayName, t])
  const activeCopy = RANKING_WINDOWS.find((window) => window.id === activeWindow) ?? RANKING_WINDOWS[0]

  return (
    <div style={styles.root}>
      <header style={styles.header}>
        <div>
          <div style={styles.eyebrow}>TOP {RANKING_LIMIT}</div>
          <h1 style={isLongUnspaced(t('ranking.globalTitle')) ? { ...styles.title, fontSize: 17 } : styles.title}><PopupMascotTitle popup="userRanking">{t('ranking.globalTitle')}</PopupMascotTitle></h1>
        </div>
        <div style={styles.playerStats}>
          <span style={styles.playerStatChip}>{t('ranking.myRuns')} <strong>{progressKnown ? totalRuns : unknownProgress}</strong>{progressKnown && t('ranking.myRunsUnit')}</span>
          {activeWindow !== 'allTime' && <span style={styles.playerStatChip}>{t('ranking.myBest')} <strong>{progressKnown ? formatRankScore(bestScore) : unknownProgress}</strong></span>}
          {!progressKnown && progressStatus === 'error' && <button type="button" style={styles.submitRetryButton} onClick={() => { void retryProgress?.() }}>{t('common.retry')}</button>}
        </div>
      </header>

      <RankingWindowTabs
        ariaLabel={t('ranking.tabsAria')}
        value={activeWindow}
        onChange={setActiveWindow}
      />

      <p style={styles.windowNote}>{t(activeCopy.noteKey)}</p>
      {isQaAppBuild() && <p role="note" data-testid="ranking-test-note" style={styles.windowNote}>{TEST_RANKING_NOTE}</p>}

      {readErrors[activeWindow] && <div role="alert">{t('ranking.readFailed')} <button type="button" style={styles.submitRetryButton} onClick={() => setReadRevision(value => value + 1)}>{t('common.retry')}</button></div>}

      {notice && (
        <div
          style={styles.submitNotice(notice.tone)}
          role={notice.tone === 'bad' ? 'alert' : 'status'}
          aria-label={t('ranking.submit.noticeAria')}
        >
          <span style={styles.submitNoticeText}>{t(notice.key)}</span>
          {notice.canRetry && (
            <button type="button" style={styles.submitRetryButton} onClick={() => { void retrySubmission?.() }}>
              {t('ranking.submit.retry')}
            </button>
          )}
        </div>
      )}

      <div style={styles.tableHeader} aria-hidden="true">
        <span>{t('ranking.colRank')}</span>
        <span>{t('ranking.colUser')}</span>
        <span style={styles.tableHeaderScore}>{t('ranking.colScore')}</span>
      </div>

      {activeWindow !== 'allTime' && <section data-panel-state="special" style={styles.seasonPanel}>
        <span style={styles.seasonLabel}>{t('lobby.season')}</span>
        <strong style={styles.seasonName}>{displaySeasonName('첫 생존 시즌')}</strong>
      </section>}

      {reading && <div role="status">{t('loading.ranking')}</div>}
      {!reading && !readErrors[activeWindow] && <ol style={styles.list} aria-label={t('ranking.listAria', { limit: RANKING_LIMIT })}>
        {rows.map((row) => (
          <RankingRow key={row.rank} row={row} />
        ))}
      </ol>}
      {!reading && !readErrors[activeWindow] && myRow && <ol style={styles.myList} aria-label={t('ranking.myRow')}>
        <RankingRow row={myRow} testId="ranking-my-row" />
      </ol>}
      {!reading && !readErrors[activeWindow] && thisRunRow && <ol style={styles.myList} aria-label={t('ranking.thisRun')}>
        <RankingRow row={thisRunRow} testId="ranking-this-run-row" />
      </ol>}

      <button type="button" data-ui-sfx="close" style={styles.backButton} onClick={onBack}>
        {t('ranking.goBack')}
      </button>
    </div>
  )
}

// 시도조차 하지 않은 사유만 화이트리스트로 문구에 매핑한다. 모르는 사유가 들어와도
// 안내를 통째로 삼키면 예전과 똑같이 "빈 보드 + 침묵"이 되므로 일반 실패 문구로 떨어뜨린다.
const NOT_SUBMITTED_KEYS = {
  signedOut: 'ranking.submit.signedOut',
  unconfigured: 'ranking.submit.unconfigured',
  seasonOff: 'ranking.submit.seasonOff',
  progressUnavailable: 'ranking.submit.progressUnavailable',
}

// 제출 상태 → 배너 한 줄. "보드가 비었다"와 "내 기록이 안 올라갔다"를 가르는 유일한 지점이다.
// window: 지금 보고 있는 통합 보드 창. 이번 판이 다른 버킷(스테이지·다른 창)에서만 최고였다면
// 이 창 기준으로는 "그대로"다 — 반영됐다고 말하면 보드에서 이번 점수를 찾게 된다.
export function buildSubmitNotice(submission, window = null) {
  // 앱 진입 때 보내는 0점 참가 등록은 플레이 기록이 아니다. "이번 판 최고기록 반영" 같은
  // 안내는 실제로 방금 끝난 판을 제출했을 때만 보인다.
  if (submission?.entrant) return null
  const status = submission?.status
  if (status === 'pending') return { key: 'ranking.submit.pending', tone: 'neutral', canRetry: false }
  if (status === 'recorded' && window && Array.isArray(submission.bestOn) && !submission.bestOn.includes(window)) return { key: 'ranking.submit.notBest', tone: 'neutral', canRetry: false }
  if (status === 'recorded') return { key: 'ranking.submit.recorded', tone: 'good', canRetry: false }
  if (status === 'notBest') return { key: 'ranking.submit.notBest', tone: 'neutral', canRetry: false }
  if (status === 'failed') {
    // 네트워크 실패만 재시도 버튼을 준다. 규칙 거부는 같은 페이로드를 다시 쏴도 또 거부된다.
    const network = submission.reason !== 'rejected'
    return {
      key: submission.partial ? (network ? 'ranking.submit.partialNetwork' : 'ranking.submit.partialRejected') : (network ? 'ranking.submit.failedNetwork' : 'ranking.submit.failedRejected'),
      tone: 'bad',
      canRetry: true,
    }
  }
  if (status === 'notSubmitted') {
    return { key: NOT_SUBMITTED_KEYS[submission.reason] ?? 'ranking.submit.failedRejected', tone: 'bad', canRetry: false }
  }
  return null
}

function RankingRow({ row, testId }) {
  return (
    <li data-testid={testId} style={styles.row(row.empty, row.local)}>
      <span style={styles.rank}>{row.rankLabel ?? translate('ranking.rankSuffix', { rank: row.rank })}</span>
      <span style={styles.name}>
        <span style={styles.nameText}>{row.empty ? translate('ranking.noRecord') : displayNickname(row.displayName)}</span>
        {!row.empty && row.local && <span data-panel-state="local" style={styles.localBadge}>ME</span>}
      </span>
      <span style={styles.score}>{row.empty ? '-' : formatRankScore(row.score)}</span>
      <span style={styles.stage}>{row.empty ? '' : `${row.stageLabel} · ${formatSurvivalTime(row.survivalSeconds)}${row.cleared ? translate('ranking.clearedSuffix') : ''}`}</span>
      {!row.empty && <span style={styles.lastPlayed}>{translate('ranking.lastPlayed')} · {formatLastPlayedAt(row.lastPlayedAt)}</span>}
    </li>
  )
}

const styles = {
  root: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    // 2026-12-22 UI 디버깅: 노치·홈 표시줄(safe-area)을 비워 둔다 — 로비·HUD·모달과 같은 규칙. 인셋 0인 기기는 그대로.
    padding: 'calc(18px + env(safe-area-inset-top, 0px)) 14px calc(14px + env(safe-area-inset-bottom, 0px))',
    boxSizing: 'border-box',
    background: `linear-gradient(180deg, ${panelTone.navy} 0%, #211c2b 54%, #131018 100%)`,
    color: '#f8f7f2',
    fontFamily: "'Segoe UI', sans-serif",
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '4px 2px 8px',
    borderBottom: `4px solid ${panelTone.sky}`,
  },
  eyebrow: {
    color: panelTone.amber,
    fontSize: 12,
    lineHeight: 1,
    fontWeight: 1000,
    letterSpacing: 0,
  },
  title: {
    margin: '5px 0 0',
    color: '#f8f7f2',
    fontSize: 28,
    lineHeight: 1,
    fontWeight: 1000,
    letterSpacing: 0,
    textShadow: '0 3px 0 #050209',
  },
  playerStats: {
    minWidth: 142,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  playerStatChip: {
    display: 'block',
    padding: '6px 8px',
    border: '2px solid #050209',
    borderRadius: 8,
    background: panelTone.amber,
    color: '#050209',
    boxShadow: '0 2px 0 #050209',
    fontSize: 11,
    lineHeight: 1,
    fontWeight: 900,
    textAlign: 'center',
  },
  // 열 머리는 행 카드와 같은 격자를 쓴다. 왼쪽 여백 14 = 목록 패딩 2 + 카드 테두리 2 + 카드 패딩 10.
  // 스크롤바 자리도 목록과 똑같이 예약해야 데스크톱에서 '점수'가 점수 열 끝에 맞는다.
  tableHeader: {
    flex: '0 0 auto',
    display: 'grid',
    gridTemplateColumns: ROW_COLUMNS,
    columnGap: 8,
    padding: '0 14px',
    overflow: 'hidden',
    scrollbarGutter: 'stable',
    color: '#c8c1d7',
    fontSize: 11,
    lineHeight: 1,
    fontWeight: 900,
  },
  tableHeaderScore: { justifySelf: 'end' },
  windowNote: {
    margin: 0,
    color: '#c8c1d7',
    fontSize: 11,
    lineHeight: 1.25,
    fontWeight: 900,
  },
  submitNotice: (tone) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 10px',
    border: '2px solid #050209',
    borderRadius: 8,
    background: tone === 'bad' ? '#ff8a7a' : tone === 'good' ? '#8de08a' : '#e6e1f0',
    color: '#050209',
    boxShadow: '0 3px 0 #050209',
    fontSize: 11,
    lineHeight: 1.25,
    fontWeight: 900,
  }),
  submitNoticeText: {
    flex: 1,
    minWidth: 0,
  },
  submitRetryButton: {
    flex: '0 0 auto',
    minHeight: 44,
    padding: '0 10px',
    border: '2px solid #050209',
    borderRadius: 8,
    background: panelTone.amber,
    color: '#050209',
    fontSize: 11,
    lineHeight: 1,
    fontWeight: 1000,
    cursor: 'pointer',
    boxShadow: '0 2px 0 #050209',
  },
  seasonPanel: {
    display: 'grid',
    gridTemplateColumns: '42px minmax(0, 1fr)',
    gap: '2px 8px',
    padding: '8px 10px',
    border: '2px solid #050209',
    borderRadius: 8,
    background: panelTone.sky,
    color: '#050209',
    boxShadow: '0 3px 0 #050209',
  },
  seasonLabel: {
    alignSelf: 'center',
    fontSize: 11,
    lineHeight: 1,
    fontWeight: 1000,
  },
  seasonName: {
    minWidth: 0,
    overflow: 'hidden',
    fontSize: 13,
    lineHeight: 1.1,
    fontWeight: 1000,
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
  },
  // 목록이 남는 높이를 전부 차지하고, 내 기록 줄은 그 바로 아래에 붙는다.
  list: {
    flex: '1 1 0',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 7,
    margin: 0,
    padding: '2px 2px 4px',
    overflowY: 'auto',
    scrollbarGutter: 'stable',
    listStyle: 'none',
  },
  myList: {
    flex: '0 0 auto',
    margin: 0,
    padding: '0 2px',
    overflow: 'hidden',
    scrollbarGutter: 'stable',
    listStyle: 'none',
  },
  // 순위 | 이름·기록·마지막 플레이 | 점수. 순위와 점수는 세 줄 전체에 걸쳐 세로 가운데에 놓인다.
  // flexShrink 0이 없으면 목록이 좁아질 때 카드가 48px로 눌려 이름과 기록 줄이 겹친다.
  row: (empty, local) => ({
    flex: '0 0 auto',
    minHeight: 48,
    display: 'grid',
    gridTemplateColumns: ROW_COLUMNS,
    alignItems: 'center',
    columnGap: 8,
    rowGap: 3,
    padding: '8px 10px',
    border: '2px solid #050209',
    borderRadius: 8,
    background: empty ? 'rgba(248,247,242,0.12)' : local ? '#f7d17e' : 'rgba(248,247,242,0.92)',
    color: empty ? '#8f879e' : '#050209',
    boxShadow: empty ? '0 2px 0 #050209' : '0 3px 0 #050209',
    boxSizing: 'border-box',
  }),
  rank: {
    gridColumn: 1,
    gridRow: '1 / span 3',
    minWidth: 0,
    fontSize: 15,
    lineHeight: 1.1,
    fontWeight: 1000,
    wordBreak: 'keep-all',
    overflowWrap: 'anywhere',
  },
  name: {
    gridColumn: 2,
    gridRow: 1,
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 14,
    lineHeight: 1.25,
    fontWeight: 1000,
  },
  nameText: {
    minWidth: 0,
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
  },
  localBadge: {
    flex: '0 0 auto',
    padding: '2px 5px',
    border: '1.5px solid #050209',
    borderRadius: 6,
    background: panelTone.sky,
    color: '#050209',
    fontSize: 9,
    lineHeight: 1,
    fontWeight: 1000,
  },
  score: {
    gridColumn: 3,
    gridRow: '1 / span 3',
    justifySelf: 'end',
    fontSize: 15,
    lineHeight: 1,
    fontWeight: 1000,
    whiteSpace: 'nowrap',
  },
  stage: {
    gridColumn: 2,
    gridRow: 2,
    minWidth: 0,
    overflow: 'hidden',
    color: 'rgba(5,2,9,0.66)',
    fontSize: 10,
    lineHeight: 1.3,
    fontWeight: 900,
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
  },
  backButton: {
    width: '100%',
    minHeight: 48,
    border: '2px solid #050209',
    borderRadius: 8,
    background: panelTone.sky,
    color: '#050209',
    fontSize: 17,
    lineHeight: 1,
    fontWeight: 1000,
    cursor: 'pointer',
    boxShadow: '0 4px 0 #050209',
  },
  lastPlayed: { gridColumn: 2, gridRow: 3, minWidth: 0, fontSize: 10, lineHeight: 1.3, overflowWrap: 'anywhere', color: '#51495a' },
}
