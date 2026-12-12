// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, Simulate } from 'react-dom/test-utils'
import AdminPage, { summarizeVisitors } from './AdminPage.jsx'

const inspectionMocks = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  subscribe: vi.fn(),
}))
const visitorMocks = vi.hoisted(() => ({ fetch: vi.fn(), setInternal: vi.fn() }))
vi.mock('../lib/firebaseAdminVisitors.js', () => ({
  fetchAdminVisitors: visitorMocks.fetch,
  setAdminVisitorInternal: visitorMocks.setInternal,
}))

vi.mock('../lib/firebaseInspectionMode.js', () => ({
  startInspection: inspectionMocks.start,
  stopInspection: inspectionMocks.stop,
  subscribeInspectionMode: inspectionMocks.subscribe,
  getInspectionPhase: (state, nowMs) => {
    if (!state?.enabled) return 'inactive'
    if (nowMs < state.startsAt) return 'scheduled'
    return nowMs < state.endsAt ? 'active' : 'inactive'
  },
}))

describe('AdminPage', () => {
  let container
  let root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    inspectionMocks.start.mockReset()
    inspectionMocks.stop.mockReset()
    inspectionMocks.subscribe.mockReset().mockReturnValue(vi.fn())
    visitorMocks.fetch.mockReset().mockResolvedValue([])
    visitorMocks.setInternal.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const buttonByText = (text) => [...container.querySelectorAll('button')].find((button) => button.textContent === text)

  it('opens on the inspection tab and no longer offers the in-memory-only settings tabs', () => {
    act(() => {
      root.render(<AdminPage />)
    })

    expect(container.textContent).toContain('운영 콘솔')
    const tabs = [...container.querySelectorAll('nav button')].map((button) => button.textContent)
    expect(tabs).toEqual(['점검 모드', '바로가기'])
    expect(container.querySelector('[name="inspectionStartsAt"]')).not.toBeNull()
    expect(container.textContent).not.toContain('게임 밸런스')
    expect(container.textContent).not.toContain('랭킹/시즌')
    expect(container.textContent).not.toContain('웨이브 컨트롤')
  })

  it('lists the operator shortcuts as new-tab links', () => {
    act(() => {
      root.render(<AdminPage />)
    })
    const tab = [...container.querySelectorAll('nav button')].find((button) => button.textContent === '바로가기')
    act(() => tab.click())

    const links = [...container.querySelectorAll('a')]
    const hrefOf = (label) => links.find((a) => a.textContent.includes(label))?.getAttribute('href')
    expect(hrefOf('라이브 게임')).toBe('https://escapezombie.com/')
    expect(hrefOf('그래픽 스튜디오')).toBe('/graphics-studio')
    expect(hrefOf('Firebase 콘솔')).toBe('https://console.firebase.google.com/project/escape-zombie-school/overview')
    expect(hrefOf('네이버 블로그')).toBe('https://blog.naver.com/autostream')
    expect(links.length).toBe(13)
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
      expect(link.getAttribute('href')).not.toMatch(/github|@/i)
    }
  })

  const master = { uid: 'qa-master', email: 'zard5388@gmail.com', emailVerified: true, providerIds: ['google.com'] }
  const openVisitors = async (user = master) => {
    await act(async () => root.render(<AdminPage user={user} />))
    const button = [...container.querySelectorAll('nav button')].find((b) => b.textContent === '접속자')
    if (button) await act(async () => button.click())
    return button
  }

  it('never displays the protected visitor tab or fetches emails for a non-master', async () => {
    expect(await openVisitors({ ...master, emailVerified: false })).toBeUndefined()
    expect(visitorMocks.fetch).not.toHaveBeenCalled()
  })

  it('shows the visitor tab between inspection and shortcuts for the master', async () => {
    await openVisitors()
    const tabs = [...container.querySelectorAll('nav button')].map((button) => button.textContent)
    expect(tabs).toEqual(['점검 모드', '접속자', '바로가기'])
  })

  it('shows Google mail, UID, nickname and full visit time, with honest guest and unknown rows', async () => {
    visitorMocks.fetch.mockResolvedValueOnce([
      { uid: 'qa-google', nickname: '닉네임', authType: 'google.com', email: 'actual@example.com', firstVisitedAt: Date.parse('2026-10-18T00:00:00Z'), lastVisitedAt: Date.parse('2026-10-18T01:02:03Z') },
      { uid: 'qa-guest', authType: 'anonymous' },
      { uid: 'qa-unknown', authType: 'unknown', linkedGoogleEmail: 'linked@example.com', provenance: 'historical-auth-only' },
    ])
    await openVisitors()
    expect(container.textContent).toContain('actual@example.com')
    expect(container.textContent).toContain('qa-google')
    expect(container.textContent).toContain('닉네임')
    expect(container.textContent).toContain('2026-10-18 10:02:03 KST')
    expect(container.textContent).toContain('게스트 · 이메일 없음')
    expect(container.textContent).toContain('인증 종류 미확인')
    expect(container.textContent).toContain('linked@example.com')
    expect(container.textContent).toContain('연결된 Google 이메일 · 최근 로그인 방식 미상')
    expect(container.textContent).toContain('인증 계정만 · 방문 기록 미확인')
    expect(container.querySelector('caption').textContent).toContain('계정 3개')
    expect(container.textContent).toContain('시각 기록 없음')
    expect(container.querySelector('table').parentElement.style.overflowX).toBe('auto')
  })

  it('shows loading, failure, retry and an empty directory without retaining prior private rows', async () => {
    let reject
    visitorMocks.fetch.mockReturnValueOnce(new Promise((_resolve, no) => { reject = no }))
    await openVisitors()
    expect(container.textContent).toContain('접속자를 불러오는 중')
    await act(async () => reject(new Error('permission denied')))
    expect(container.querySelector('[role="alert"]').textContent).toContain('불러오지 못했습니다')
    visitorMocks.fetch.mockResolvedValueOnce([])
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === '새로고침').click())
    expect(container.textContent).toContain('저장된 접속 기록이 없습니다')
  })

  it('immediately removes private emails when the current user loses master access', async () => {
    visitorMocks.fetch.mockResolvedValue([{ uid: 'qa-private', authType: 'google.com', email: 'private@example.com' }])
    await openVisitors()
    expect(container.textContent).toContain('private@example.com')
    await act(async () => root.render(<AdminPage user={{ uid: 'qa-other' }} />))
    expect(container.textContent).not.toContain('private@example.com')
    expect(container.textContent).toContain('최고관리자만 조회할 수 있습니다')
  })

  it('starts inspection with the configured period and message', async () => {
    const user = { uid: 'master' }
    inspectionMocks.start.mockResolvedValue({
      enabled: true, startsAt: Date.parse('2026-08-08T10:00'), endsAt: Date.parse('2026-08-08T11:00'), message: '점검 안내',
    })
    act(() => root.render(<AdminPage user={user} />))

    const tab = [...container.querySelectorAll('button')].find((button) => button.textContent === '점검 모드')
    act(() => tab.click())
    const setValue = (name, value) => {
      const input = container.querySelector(`[name="${name}"]`)
      act(() => {
        Simulate.change(input, { target: { value } })
      })
    }
    setValue('inspectionStartsAt', '2026-08-08T10:00')
    setValue('inspectionEndsAt', '2026-08-08T11:00')
    setValue('inspectionMessage', '점검 안내')

    act(() => buttonByText('점검 시작').click())
    expect(inspectionMocks.start).not.toHaveBeenCalled()
    expect(container.querySelector('[aria-label="점검 시작 확인"]').textContent).toContain('모든 플레이어가 즉시 점검 화면으로 바뀝니다')

    await act(async () => {
      buttonByText('확인').click()
      await Promise.resolve()
    })

    expect(inspectionMocks.start).toHaveBeenCalledWith({
      user,
      startsAt: Date.parse('2026-08-08T10:00'),
      endsAt: Date.parse('2026-08-08T11:00'),
      message: '점검 안내',
    })
    expect(container.textContent).toContain('점검 기간을 저장했습니다.')
  })

  it('stops inspection immediately for the current verified user', async () => {
    const user = { uid: 'master' }
    inspectionMocks.stop.mockResolvedValue({ enabled: false, startsAt: 0, endsAt: 1, message: '' })
    act(() => root.render(<AdminPage user={user} />))
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === '점검 모드').click())

    act(() => buttonByText('즉시 종료').click())
    expect(inspectionMocks.stop).not.toHaveBeenCalled()
    expect(container.querySelector('[aria-label="즉시 종료 확인"]')).not.toBeNull()

    await act(async () => {
      buttonByText('확인').click()
      await Promise.resolve()
    })

    expect(inspectionMocks.stop).toHaveBeenCalledWith({ user })
    expect(container.textContent).toContain('점검을 즉시 종료했습니다.')
  })

  it('cancelling either confirm row writes nothing and brings the original buttons back', async () => {
    act(() => root.render(<AdminPage user={{ uid: 'master' }} />))
    act(() => buttonByText('점검 시작').click())
    act(() => buttonByText('취소').click())
    expect(buttonByText('점검 시작')).toBeDefined()
    act(() => buttonByText('즉시 종료').click())
    act(() => buttonByText('취소').click())
    expect(buttonByText('즉시 종료')).toBeDefined()
    expect(buttonByText('확인')).toBeUndefined()
    expect(inspectionMocks.start).not.toHaveBeenCalled()
    expect(inspectionMocks.stop).not.toHaveBeenCalled()
  })

  it('shows validation errors on the first tap instead of the confirm row', () => {
    act(() => root.render(<AdminPage user={{ uid: 'master' }} />))
    act(() => Simulate.change(container.querySelector('[name="inspectionMessage"]'), { target: { value: '   ' } }))
    act(() => buttonByText('점검 시작').click())
    expect(container.textContent).toContain('점검 안내문을 입력해 주세요.')
    expect(buttonByText('확인')).toBeUndefined()
    expect(inspectionMocks.start).not.toHaveBeenCalled()
  })

  it('shows the operation state to everyone but the visitor summary only to the master', async () => {
    const now = Date.now()
    inspectionMocks.subscribe.mockImplementation(({ onState }) => {
      onState({ enabled: true, startsAt: now - 60_000, endsAt: now + 60 * 60_000, message: '점검' })
      return vi.fn()
    })
    await act(async () => root.render(<AdminPage user={{ uid: 'someone' }} />))
    const strip = () => container.querySelector('[aria-label="운영 현황"]')
    expect(strip().querySelector('[data-stat="operation"]').textContent).toMatch(/^운영 상태점검 중 · .+ 종료$/)
    expect(strip().querySelector('[data-stat="total"]')).toBeNull()
    expect(visitorMocks.fetch).not.toHaveBeenCalled()

    visitorMocks.fetch.mockResolvedValueOnce([
      { uid: 'g', authType: 'google.com', firstVisitedAt: now, lastVisitedAt: now },
      { uid: 'a', authType: 'anonymous', firstVisitedAt: now - 30 * 86_400_000, lastVisitedAt: now - 3 * 86_400_000 },
      { uid: 'b', authType: 'anonymous' },
    ])
    await act(async () => root.render(<AdminPage user={master} />))
    const stat = (key) => strip().querySelector(`[data-stat="${key}"] strong`).textContent
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(1)
    expect([stat('total'), stat('google'), stat('guest'), stat('today'), stat('last7Days'), stat('newToday')]).toEqual(['3', '1', '2', '1', '2', '1'])

    // 탭을 열어도 다시 부르지 않는다 — 현황과 탭이 같은 명부를 쓴다.
    await act(async () => buttonByText('접속자').click())
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(1)
    expect(container.querySelector('caption').textContent).toContain('계정 3개')

    // 새로고침은 탭과 현황을 함께 갱신한다.
    visitorMocks.fetch.mockResolvedValueOnce([{ uid: 'only', authType: 'google.com', firstVisitedAt: now, lastVisitedAt: now }])
    await act(async () => buttonByText('새로고침').click())
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(2)
    expect(stat('total')).toBe('1')
    expect(container.querySelector('caption').textContent).toContain('계정 1개')
  })

  it('labels scheduled and normal operation in the strip', async () => {
    const now = Date.now()
    inspectionMocks.subscribe.mockImplementation(({ onState }) => {
      onState({ enabled: true, startsAt: now + 60 * 60_000, endsAt: now + 2 * 60 * 60_000, message: '점검' })
      return vi.fn()
    })
    await act(async () => root.render(<AdminPage />))
    const operation = () => container.querySelector('[data-stat="operation"] strong').textContent
    expect(operation()).toMatch(/^점검 예약 · .+ 시작$/)

    act(() => root.unmount())
    root = createRoot(container)
    inspectionMocks.subscribe.mockImplementation(({ onState }) => {
      onState({ enabled: false, startsAt: 0, endsAt: 0, message: '' })
      return vi.fn()
    })
    await act(async () => root.render(<AdminPage />))
    expect(operation()).toBe('정상 운영')
  })
})

describe('summarizeVisitors', () => {
  it('counts accounts by auth type and by KST day boundaries', () => {
    const nowMs = Date.parse('2026-12-10T03:00:00Z') // KST 12-10 12:00
    const rows = [
      { uid: 'new-today', authType: 'google.com', firstVisitedAt: Date.parse('2026-12-09T15:00:00Z'), lastVisitedAt: Date.parse('2026-12-10T02:00:00Z') },
      { uid: 'yesterday-kst', authType: 'anonymous', firstVisitedAt: Date.parse('2026-12-01T00:00:00Z'), lastVisitedAt: Date.parse('2026-12-09T14:59:59Z') },
      { uid: 'six-days-back', authType: 'google.com', firstVisitedAt: Date.parse('2026-11-01T00:00:00Z'), lastVisitedAt: Date.parse('2026-12-03T15:00:00Z') },
      { uid: 'seven-days-back', authType: 'anonymous', lastVisitedAt: Date.parse('2026-12-03T14:59:59Z') },
      { uid: 'no-times', authType: 'unknown' },
    ]
    expect(summarizeVisitors(rows, nowMs)).toEqual({
      total: 5, google: 2, guest: 2, unknown: 1, today: 1, last7Days: 3, newToday: 1, human: 0, humanToday: 0, internal: 0,
    })
    expect(summarizeVisitors([], nowMs)).toEqual({ total: 0, google: 0, guest: 0, unknown: 0, today: 0, last7Days: 0, newToday: 0, human: 0, humanToday: 0, internal: 0 })
  })

  it('drops internal rows from every count and counts humans by stage entry or ranking record', () => {
    const nowMs = Date.parse('2026-12-10T03:00:00Z') // KST 12-10 12:00
    const todayVisit = Date.parse('2026-12-10T01:00:00Z')
    const rows = [
      { uid: 'stage-today', authType: 'google.com', firstVisitedAt: todayVisit, lastVisitedAt: todayVisit, lastStageEnteredAt: todayVisit },
      { uid: 'ranking-old', authType: 'anonymous', lastVisitedAt: Date.parse('2026-12-05T00:00:00Z'), rankingPlayedAt: Date.parse('2026-11-01T00:00:00Z') },
      { uid: 'ranking-today', authType: 'anonymous', lastVisitedAt: todayVisit, rankingPlayedAt: todayVisit },
      { uid: 'visit-only', authType: 'anonymous', lastVisitedAt: todayVisit },
      { uid: 'ours-1', authType: 'google.com', internal: true, firstVisitedAt: todayVisit, lastVisitedAt: todayVisit, lastStageEnteredAt: todayVisit },
      { uid: 'ours-2', authType: 'unknown', internal: true, rankingPlayedAt: todayVisit },
    ]
    expect(summarizeVisitors(rows, nowMs)).toEqual({
      total: 4, google: 1, guest: 3, unknown: 0, today: 3, last7Days: 4, newToday: 1, human: 3, humanToday: 2, internal: 2,
    })
  })

  it('counts 오늘 사람 by the latest human evidence day, not by a title-only visit today', () => {
    const nowMs = Date.parse('2026-12-10T03:00:00Z') // KST 12-10 12:00
    const todayVisit = Date.parse('2026-12-10T01:00:00Z')
    const yesterdayKst = Date.parse('2026-12-09T14:59:59Z') // KST 12-09 23:59:59
    const todayKstStart = Date.parse('2026-12-09T15:00:00Z') // KST 12-10 00:00
    const humanToday = (row) => summarizeVisitors([row], nowMs).humanToday
    // 어제 플레이, 오늘은 타이틀만 열었다 → 세지 않는다.
    expect(humanToday({ uid: 'stage-yesterday', lastVisitedAt: todayVisit, lastStageEnteredAt: yesterdayKst })).toBe(0)
    expect(humanToday({ uid: 'ranking-yesterday', lastVisitedAt: todayVisit, rankingPlayedAt: yesterdayKst })).toBe(0)
    // 오늘 스테이지 진입 → 센다. 방문 시각이 없어도 근거 시각으로 판단한다.
    expect(humanToday({ uid: 'stage-today', lastStageEnteredAt: todayKstStart })).toBe(1)
    // 오늘 랭킹 플레이 → 센다. 스테이지 진입이 더 옛날이어도 늦은 쪽을 쓴다.
    expect(humanToday({ uid: 'ranking-today', lastStageEnteredAt: yesterdayKst, rankingPlayedAt: todayVisit })).toBe(1)
    // 내부 계정은 오늘 플레이해도 빠진다.
    expect(humanToday({ uid: 'ours', internal: true, lastStageEnteredAt: todayVisit })).toBe(0)
  })
})

describe('AdminPage visitor human/internal view', () => {
  let container
  let root
  const master = { uid: 'qa-master', email: 'zard5388@gmail.com', emailVerified: true, providerIds: ['google.com'] }
  const now = Date.now()
  const visitorRows = [
    { uid: 'u-stage', authType: 'google.com', lastVisitedAt: now, lastStageEnteredAt: now },
    { uid: 'u-ranking', authType: 'anonymous', lastVisitedAt: now, rankingPlayedAt: now - 2 * 86_400_000 },
    { uid: 'u-visit', authType: 'anonymous', lastVisitedAt: now },
    { uid: 'u-ours', authType: 'google.com', internal: true, lastVisitedAt: now, lastStageEnteredAt: now },
  ]

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    inspectionMocks.subscribe.mockReset().mockReturnValue(vi.fn())
    visitorMocks.fetch.mockReset().mockResolvedValue(visitorRows)
    visitorMocks.setInternal.mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  const openVisitors = async () => {
    await act(async () => root.render(<AdminPage user={master} />))
    await act(async () => [...container.querySelectorAll('nav button')].find((b) => b.textContent === '접속자').click())
  }
  const markButton = (uid) => container.querySelector(`[data-mark-uid="${uid}"]`)

  it('hides our test rows until the checkbox is ticked and labels each row by human evidence', async () => {
    await act(async () => root.render(<AdminPage user={master} />))
    const stat = (key) => container.querySelector(`[data-stat="${key}"] strong`).textContent
    expect([stat('total'), stat('human'), stat('humanToday')]).toEqual(['3', '2', '1'])
    expect(container.querySelector('[aria-label="운영 현황"]').textContent).toContain('우리 테스트 1계정 제외')

    await act(async () => [...container.querySelectorAll('nav button')].find((b) => b.textContent === '접속자').click())
    const headers = [...container.querySelectorAll('th')].map((th) => th.textContent)
    expect(headers).toContain('사람 여부')
    expect(headers[headers.length - 1]).toBe('관리')
    expect(container.textContent).toMatch(/스테이지 진입 · \d{4}-/)
    expect(container.textContent).toMatch(/플레이 기록 있음 · \d{4}-/)
    expect(container.textContent).toContain('방문만 · 미확인')
    expect(container.textContent).not.toContain('u-ours')
    expect(container.textContent).toContain('1계정 숨김')
    expect(container.querySelector('caption').textContent).toContain('계정 3개')

    const checkbox = container.querySelector('input[type="checkbox"]')
    expect(checkbox.checked).toBe(false)
    expect(checkbox.closest('label').textContent).toContain('우리 테스트 포함해서 보기')
    await act(async () => checkbox.click())
    expect(container.textContent).toContain('u-ours')
    expect(container.querySelector('tr[data-internal="true"]').textContent).toContain('내부')
    expect(container.querySelector('caption').textContent).toContain('계정 4개')
  })

  it('marks a row internal and unmarks an internal row, then refreshes the list', async () => {
    await openVisitors()
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(1)
    expect(markButton('u-stage').textContent).toBe('내부로 표시')

    await act(async () => markButton('u-stage').click())
    expect(visitorMocks.setInternal).toHaveBeenCalledWith(master, 'u-stage', true)
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(2)

    await act(async () => container.querySelector('input[type="checkbox"]').click())
    expect(markButton('u-ours').textContent).toBe('내부 해제')
    await act(async () => markButton('u-ours').click())
    expect(visitorMocks.setInternal).toHaveBeenLastCalledWith(master, 'u-ours', false)
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(3)
  })

  it('disables only the pending row button and shows an inline message on failure', async () => {
    let reject
    visitorMocks.setInternal.mockReturnValueOnce(new Promise((_resolve, no) => { reject = no }))
    await openVisitors()

    await act(async () => markButton('u-visit').click())
    expect(markButton('u-visit').disabled).toBe(true)
    expect(markButton('u-stage').disabled).toBe(false)

    await act(async () => reject(new Error('denied')))
    expect(markButton('u-visit').disabled).toBe(false)
    const row = markButton('u-visit').closest('tr')
    expect(row.textContent).toContain('표시를 바꾸지 못했습니다. 다시 시도해 주세요.')
    expect(markButton('u-stage').closest('tr').textContent).not.toContain('표시를 바꾸지 못했습니다')
    expect(visitorMocks.fetch).toHaveBeenCalledTimes(1)
  })
})
