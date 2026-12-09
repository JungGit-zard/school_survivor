import { useEffect, useState } from 'react'
import {
  getInspectionPhase,
  startInspection,
  stopInspection,
  subscribeInspectionMode,
} from '../lib/firebaseInspectionMode.js'
import { fetchAdminVisitors } from '../lib/firebaseAdminVisitors.js'
import { isProjectMaster } from '../lib/projectAdmin.js'
import { formatLastPlayedAt } from '../lib/userRanking.js'

const TAB_INSPECTION = 'inspection'
const TAB_VISITORS = 'visitors'
const TAB_LINKS = 'links'

// 이 청크는 공개 번들에 들어간다 — GitHub 주소·이메일·개인 이름을 넣지 않는다.
const SHORTCUT_GROUPS = [
  {
    title: '게임',
    links: [
      { label: '라이브 게임', href: 'https://escapezombie.com/' },
      { label: '그래픽 스튜디오', href: '/graphics-studio' },
      { label: '랜딩', href: '/landing' },
      { label: '개인정보처리방침', href: 'https://escapezombie.com/privacy' },
      { label: '계정 삭제 안내', href: 'https://escapezombie.com/delete-account' },
      { label: '미디어(만화·홍보)', href: 'https://media.escapezombie.com/' },
    ],
  },
  {
    title: '운영 도구',
    links: [
      { label: 'Firebase 콘솔', href: 'https://console.firebase.google.com/project/escape-zombie-school/overview' },
      { label: '실시간 DB', href: 'https://console.firebase.google.com/project/escape-zombie-school/database' },
      { label: '로그인 사용자', href: 'https://console.firebase.google.com/project/escape-zombie-school/authentication/users' },
      { label: 'Cloudflare', href: 'https://dash.cloudflare.com/' },
      { label: 'Google Analytics', href: 'https://analytics.google.com/' },
      { label: 'Play Console', href: 'https://play.google.com/console' },
    ],
  },
  {
    title: '홍보',
    links: [
      { label: '네이버 블로그', href: 'https://blog.naver.com/autostream' },
    ],
  },
]

export default function AdminPage({ user = null }) {
  const [activeTab, setActiveTab] = useState(TAB_INSPECTION)
  const [inspectionState, setInspectionState] = useState(null)
  const [inspectionBusy, setInspectionBusy] = useState(false)
  const [inspectionFeedback, setInspectionFeedback] = useState('')
  const [inspectionDraft, setInspectionDraft] = useState(() => ({
    startsAt: toDateTimeLocal(Date.now()),
    endsAt: toDateTimeLocal(Date.now() + 60 * 60 * 1000),
    message: '서비스 점검 중입니다.',
  }))

  useEffect(() => {
    let unsubscribe = null
    let disposed = false
    const handleState = (nextState) => {
      if (!disposed) setInspectionState(nextState ?? null)
    }
    const handleError = () => {
      if (!disposed) setInspectionFeedback('현재 점검 상태를 불러오지 못했습니다.')
    }
    const result = subscribeInspectionMode({ onState: handleState, onError: handleError })
    if (typeof result === 'function') {
      unsubscribe = result
    } else if (result?.then) {
      void result.then((nextUnsubscribe) => {
        if (disposed) nextUnsubscribe?.()
        else unsubscribe = nextUnsubscribe
      }).catch(handleError)
    }
    return () => {
      disposed = true
      unsubscribe?.()
    }
  }, [])

  const updateInspectionDraft = (key, value) => {
    setInspectionDraft((previous) => ({ ...previous, [key]: value }))
    setInspectionFeedback('')
  }

  const beginInspection = async () => {
    const startsAt = Date.parse(inspectionDraft.startsAt)
    const endsAt = Date.parse(inspectionDraft.endsAt)
    const message = inspectionDraft.message.trim()
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) {
      setInspectionFeedback('점검 시작과 종료 시각을 모두 입력해 주세요.')
      return
    }
    if (endsAt <= startsAt) {
      setInspectionFeedback('종료 시각은 시작 시각보다 뒤여야 합니다.')
      return
    }
    if (!message) {
      setInspectionFeedback('점검 안내문을 입력해 주세요.')
      return
    }
    setInspectionBusy(true)
    setInspectionFeedback('')
    try {
      const result = await startInspection({ user, startsAt, endsAt, message })
      if (result) setInspectionState(result.state ?? result)
      setInspectionFeedback('점검 기간을 저장했습니다.')
    } catch {
      setInspectionFeedback('점검 시작을 저장하지 못했습니다.')
    } finally {
      setInspectionBusy(false)
    }
  }

  const endInspectionNow = async () => {
    setInspectionBusy(true)
    setInspectionFeedback('')
    try {
      const result = await stopInspection({ user })
      if (result) setInspectionState(result.state ?? result)
      setInspectionFeedback('점검을 즉시 종료했습니다.')
    } catch {
      setInspectionFeedback('점검 종료를 저장하지 못했습니다.')
    } finally {
      setInspectionBusy(false)
    }
  }

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div>
          <p style={styles.kicker}>Escape! zombie school</p>
          <h1 style={styles.title}>운영 콘솔</h1>
          <p style={styles.subtitle}>점검 모드와 접속자 확인, 운영 바로가기.</p>
        </div>
        <button type="button" style={styles.linkButton} onClick={() => { window.location.href = '/' }}>
          게임으로 돌아가기
        </button>
      </header>

      <nav style={styles.tabs} aria-label="어드민 탭">
        <button
          type="button"
          style={styles.tab(activeTab === TAB_INSPECTION)}
          onClick={() => setActiveTab(TAB_INSPECTION)}
        >
          점검 모드
        </button>
        {isProjectMaster(user) && <button type="button" style={styles.tab(activeTab === TAB_VISITORS)} onClick={() => setActiveTab(TAB_VISITORS)}>접속자</button>}
        <button
          type="button"
          style={styles.tab(activeTab === TAB_LINKS)}
          onClick={() => setActiveTab(TAB_LINKS)}
        >
          바로가기
        </button>
      </nav>

      <main style={styles.content}>
        <section style={styles.panel}>
          {activeTab === TAB_INSPECTION && (
            <InspectionControls
              draft={inspectionDraft}
              state={inspectionState}
              busy={inspectionBusy}
              feedback={inspectionFeedback}
              onChange={updateInspectionDraft}
              onStart={beginInspection}
              onStop={endInspectionNow}
            />
          )}
          {activeTab === TAB_VISITORS && <VisitorControls user={user} />}
          {activeTab === TAB_LINKS && <ShortcutLinks />}
        </section>
      </main>
    </div>
  )
}

function ShortcutLinks() {
  return (
    <div>
      <SectionTitle title="바로가기" subtitle="링크는 새 탭에서 열립니다." />
      {SHORTCUT_GROUPS.map((group) => (
        <section key={group.title} aria-label={group.title} style={styles.linkGroup}>
          <h3 style={styles.linkGroupTitle}>{group.title}</h3>
          <ul style={styles.linkList}>
            {group.links.map((link) => (
              <li key={link.href}>
                <a href={link.href} target="_blank" rel="noopener noreferrer" style={styles.shortcut}>
                  <span style={styles.shortcutLabel}>{link.label}</span>
                  <span style={styles.shortcutHref}>{link.href.replace(/^https:\/\//, '').replace(/\/$/, '')}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function VisitorControls({ user }) {
  const [rows, setRows] = useState([])
  const [status, setStatus] = useState('loading')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let cancelled = false
    setRows([])
    setStatus('loading')
    fetchAdminVisitors(user).then((next) => {
      if (!cancelled) { setRows(next); setStatus('ready') }
    }).catch(() => { if (!cancelled) setStatus('error') })
    return () => { cancelled = true }
  }, [user, refresh])
  if (!isProjectMaster(user)) return <p role="alert">최고관리자만 조회할 수 있습니다.</p>
  const liveCount = rows.filter((row) => row.firstVisitedAt || row.lastVisitedAt).length
  const historicalCount = rows.filter((row) => !row.firstVisitedAt && !row.lastVisitedAt && row.provenance === 'historical-ranking-auth').length
  const authOnlyCount = rows.filter((row) => !row.firstVisitedAt && !row.lastVisitedAt && row.provenance === 'historical-auth-only').length
  return <section aria-label="관리자 전용 접속자 명부">
    <h2>접속자 · 관리자 전용</h2>
    <p>Google 이메일은 이 보호 명부에서만 표시됩니다. 과거 시각 미확인은 방문하지 않았다는 뜻이 아닙니다.</p>
    <button type="button" style={styles.linkButton} onClick={() => setRefresh((value) => value + 1)} disabled={status === 'loading'}>새로고침</button>
    {status === 'loading' && <p role="status">접속자를 불러오는 중입니다.</p>}
    {status === 'error' && <p role="alert">접속자 명부를 불러오지 못했습니다. 권한과 연결을 확인하고 새로고침해 주세요.</p>}
    {status === 'ready' && rows.length === 0 && <p role="status">저장된 접속 기록이 없습니다.</p>}
    {status === 'ready' && rows.length > 0 && <div style={{ overflowX: 'auto' }}>
      <p>실제 방문 이벤트 {liveCount}계정 · 기존 랭킹 근거 {historicalCount}계정 · 인증 계정만 {authOnlyCount}계정 · 기타 미확인 {rows.length - liveCount - historicalCount - authOnlyCount}계정</p>
      <table style={{ width: '100%', minWidth: 660, borderCollapse: 'collapse', textAlign: 'left' }}>
        <caption>계정 {rows.length}개 · 시각은 KST · 고유 사람 수가 아닙니다</caption>
        <thead><tr>{['닉네임', 'Google 이메일', 'UID', '인증 종류', '첫 방문', '최근 방문', '기록 근거'].map((label) => <th key={label} scope="col" style={{ padding: 8 }}>{label}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.uid}>
          <td style={{ padding: 8 }}>{row.nickname || '미확인'}</td>
          <td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.authType === 'anonymous' ? '게스트 · 이메일 없음' : row.authType === 'google.com' && row.email ? row.email : row.linkedGoogleEmail ? <>{row.linkedGoogleEmail}<small style={{ display: 'block' }}>연결된 Google 이메일 · 최근 로그인 방식 미상</small></> : '이메일 미확인'}</td>
          <td style={{ padding: 8, overflowWrap: 'anywhere' }}>{row.uid}</td>
          <td style={{ padding: 8 }}>{row.authType === 'anonymous' ? '게스트' : row.authType === 'google.com' ? 'Google' : '인증 종류 미확인'}</td>
          <td style={{ padding: 8 }}>{formatLastPlayedAt(row.firstVisitedAt)}</td>
          <td style={{ padding: 8 }}>{formatLastPlayedAt(row.lastVisitedAt)}</td>
          <td style={{ padding: 8 }}>{row.firstVisitedAt || row.lastVisitedAt ? '실제 방문 이벤트' : row.provenance === 'historical-auth-only' ? '인증 계정만 · 방문 기록 미확인' : row.provenance === 'historical-ranking-auth' ? '기존 랭킹·인증정보 대조' : '방문 기록 미확인'}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>
}

function toDateTimeLocal(timestamp) {
  const date = new Date(timestamp)
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function formatInspectionDate(timestamp) {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : '설정되지 않음'
}

function InspectionControls({ draft, state, busy, feedback, onChange, onStart, onStop }) {
  const phase = getInspectionPhase(state, Date.now())
  const currentLabel = phase === 'active' ? '현재 점검 중' : phase === 'scheduled' ? '점검 예약됨' : '점검 없음'
  return (
    <div>
      <SectionTitle
        title="점검 모드"
        subtitle="설정한 기간에는 일반 게임 화면 대신 점검 안내 화면이 표시됩니다. 관리자 페이지는 점검 중에도 계속 접근할 수 있습니다."
      />
      <div style={styles.inspectionGrid}>
        <label style={styles.field}>
          <span style={styles.label}>점검 시작</span>
          <input name="inspectionStartsAt" type="datetime-local" value={draft.startsAt} onChange={(event) => onChange('startsAt', event.target.value)} style={styles.input} disabled={busy} />
        </label>
        <label style={styles.field}>
          <span style={styles.label}>점검 종료</span>
          <input name="inspectionEndsAt" type="datetime-local" value={draft.endsAt} onChange={(event) => onChange('endsAt', event.target.value)} style={styles.input} disabled={busy} />
        </label>
      </div>
      <label style={styles.field}>
        <span style={styles.label}>안내문</span>
        <textarea name="inspectionMessage" value={draft.message} onChange={(event) => onChange('message', event.target.value)} style={styles.inspectionMessage} disabled={busy} />
      </label>
      <div style={styles.inspectionState} aria-live="polite">
        <strong>원격 상태: {currentLabel}</strong>
        {state?.endsAt && <span>종료 예정: {formatInspectionDate(state.endsAt)}</span>}
      </div>
      {feedback && <p role="status" style={styles.inspectionFeedback}>{feedback}</p>}
      <div style={styles.buttonRow}>
        <button type="button" style={styles.saveButton} onClick={() => void onStart()} disabled={busy}>점검 시작</button>
        <button type="button" style={styles.resetButton} onClick={() => void onStop()} disabled={busy}>즉시 종료</button>
      </div>
    </div>
  )
}

function SectionTitle({ title, subtitle }) {
  return (
    <div style={styles.sectionTitle}>
      <h2 style={styles.sectionHeading}>{title}</h2>
      <p style={styles.sectionSubtitle}>{subtitle}</p>
    </div>
  )
}

const styles = {
  inspectionGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 10 },
  inspectionMessage: { width: '100%', minHeight: 84, boxSizing: 'border-box', resize: 'vertical', padding: '9px 10px', borderRadius: 8, border: '1px solid #344052', background: '#111922', color: '#f5f8fb', font: 'inherit' },
  inspectionState: { display: 'grid', gap: 4, marginTop: 14, padding: 12, border: '1px solid #344052', borderRadius: 8, background: '#111922', color: '#dfe8f5', fontSize: 13 },
  inspectionFeedback: { margin: '10px 0 0', color: '#9de8d3', fontWeight: 800, fontSize: 13 },

  // ── 바로가기 탭 ──
  linkGroup: { marginTop: 14 },
  linkGroupTitle: { margin: '0 0 8px', fontSize: 15, color: '#dfe8f5' },
  linkList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))',
    gap: 8,
  },
  shortcut: {
    minHeight: 44,
    display: 'grid',
    alignContent: 'center',
    gap: 2,
    padding: '8px 12px',
    boxSizing: 'border-box',
    border: '1px solid #344052',
    borderRadius: 8,
    background: '#111922',
    color: '#eef3f8',
    textDecoration: 'none',
  },
  shortcutLabel: { fontSize: 14, fontWeight: 900 },
  shortcutHref: { fontSize: 11, color: '#9caabc', overflowWrap: 'anywhere' },

  page: {
    height: '100vh',
    padding: '14px 16px',
    boxSizing: 'border-box',
    background: '#11151d',
    color: '#eef3f8',
    fontFamily: "'Segoe UI', 'Noto Sans KR', sans-serif",
    overflowY: 'auto',
  },
  header: {
    maxWidth: 1248,
    minHeight: 54,
    margin: '0 auto 10px',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  kicker: {
    margin: 0,
    color: '#7ee4c8',
    fontSize: 12,
    fontWeight: 900,
    letterSpacing: 0,
  },
  title: {
    margin: '2px 0',
    fontSize: 26,
    lineHeight: 1.1,
    letterSpacing: 0,
  },
  subtitle: {
    margin: 0,
    color: '#b9c4d4',
    fontSize: 13,
  },
  linkButton: {
    minHeight: 44,
    border: '1px solid #3a4658',
    borderRadius: 8,
    background: '#1a2230',
    color: '#eef3f8',
    padding: '8px 12px',
    fontWeight: 800,
    cursor: 'pointer',
  },
  tabs: {
    maxWidth: '100%',
    boxSizing: 'border-box',
    margin: '0 auto 10px',
    display: 'inline-flex',
    flexWrap: 'wrap',
    gap: 4,
    padding: 3,
    border: '1px solid #344052',
    borderRadius: 8,
    background: '#171e29',
  },
  tab: (active) => ({
    minWidth: 96,
    minHeight: 44,
    border: 0,
    borderRadius: 6,
    background: active ? '#7ee4c8' : 'transparent',
    color: active ? '#07100f' : '#d2dbe7',
    padding: '8px 12px',
    fontWeight: 900,
    cursor: 'pointer',
  }),
  content: {
    maxWidth: 1248,
    margin: '0 auto',
  },
  panel: {
    border: '1px solid #344052',
    borderRadius: 8,
    background: '#171e29',
    padding: 14,
  },
  sectionTitle: {
    marginBottom: 10,
  },
  sectionHeading: {
    margin: '0 0 4px',
    fontSize: 20,
    lineHeight: 1.12,
    letterSpacing: 0,
  },
  sectionSubtitle: {
    margin: 0,
    color: '#b9c4d4',
    fontSize: 12,
    lineHeight: 1.35,
  },
  field: {
    display: 'grid',
    gap: 5,
    minWidth: 0,
  },
  label: {
    color: '#dfe7f2',
    fontSize: 12,
    fontWeight: 850,
  },
  input: {
    width: '100%',
    minHeight: 34,
    border: '1px solid #465368',
    borderRadius: 8,
    background: '#0f151f',
    color: '#f5f8fb',
    padding: '6px 9px',
    boxSizing: 'border-box',
    fontWeight: 800,
  },
  buttonRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 8,
    marginTop: 14,
  },
  saveButton: {
    border: 0,
    borderRadius: 8,
    background: '#7ee4c8',
    color: '#07100f',
    minHeight: 44,
    fontWeight: 950,
    cursor: 'pointer',
  },
  resetButton: {
    border: '1px solid #465368',
    borderRadius: 8,
    background: '#202a36',
    color: '#f5f8fb',
    minHeight: 44,
    fontWeight: 900,
    cursor: 'pointer',
  },
}
