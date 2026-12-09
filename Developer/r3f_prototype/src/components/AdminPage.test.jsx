// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, Simulate } from 'react-dom/test-utils'
import AdminPage from './AdminPage.jsx'

const inspectionMocks = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  subscribe: vi.fn(),
}))
const visitorMocks = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('../lib/firebaseAdminVisitors.js', () => ({ fetchAdminVisitors: visitorMocks.fetch }))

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
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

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

    await act(async () => {
      [...container.querySelectorAll('button')].find((button) => button.textContent === '점검 시작').click()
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

    await act(async () => {
      [...container.querySelectorAll('button')].find((button) => button.textContent === '즉시 종료').click()
      await Promise.resolve()
    })

    expect(inspectionMocks.stop).toHaveBeenCalledWith({ user })
    expect(container.textContent).toContain('점검을 즉시 종료했습니다.')
  })
})
