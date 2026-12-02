// @vitest-environment jsdom
// 글로벌 보드도 상위 50개만 그린다. 본인 엔트리가 잘려도 "내 기록" 줄로 보여야 한다(2026-10-26 Terry 보고).
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: async (user) => user ?? { uid: 'anon-me', isAnonymous: true }, getGuestRankingNicknameForUid: () => '' }))
vi.mock('../lib/firebaseRanking.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isFirebaseRankingConfigured: vi.fn(() => true),
  subscribeGlobalRanking: vi.fn((window, onRows) => {
    onRows(Array.from({ length: 50 }, (_, i) => ({ uid: `top-${i}`, displayName: `Top${i}`, score: 100 - i, timeMs: 1000, stageId: 'stage1', cleared: false })))
    return () => {}
  }),
  fetchMyRankingEntry: vi.fn(async () => null),
}))
import UserRanking from './UserRanking.jsx'
import { fetchMyRankingEntry } from '../lib/firebaseRanking.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'

let root
let host
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useAuthStore.setState({ user: null, progressStatus: 'idle' })
  useGameStore.setState({ rankingSubmission: null })
  vi.mocked(fetchMyRankingEntry).mockReset().mockResolvedValue(null)
})
afterEach(() => {
  if (root) act(() => root.unmount())
  host?.remove()
  root = null
})

async function render() {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<UserRanking onBack={() => {}} />))
  await act(async () => {})
}

it('shows my own 0-point global entry outside the top 50', async () => {
  vi.mocked(fetchMyRankingEntry).mockResolvedValue({ uid: 'anon-me', displayName: '생존자-me', score: 0, timeMs: 0, stageId: 'stage1', cleared: false })
  await render()

  expect(fetchMyRankingEntry).toHaveBeenCalledWith(expect.objectContaining({ uid: 'anon-me' }), 'allTime', null)
  const mine = host.querySelector('[data-testid="ranking-my-row"]')
  expect(mine).not.toBeNull()
  expect(mine.textContent).toContain('내 기록')
  expect(mine.textContent).toContain('생존자-me')
  expect(mine.textContent).toContain('0점')
})

it('does not duplicate my row when I am on the board', async () => {
  vi.mocked(fetchMyRankingEntry).mockResolvedValue({ uid: 'top-0', displayName: 'Top0', score: 100, timeMs: 1000, stageId: 'stage1', cleared: false })
  await render()

  expect(host.querySelector('[data-testid="ranking-my-row"]')).toBeNull()
})

// Terry 2026-12-02 "판 끝나고 보면 내 점수가 안 보인다": 보드는 창마다 내 최고 하나만 남긴다.
// 방금 끝난 판이 누적 최고를 못 넘으면 누적 보드에는 옛 최고만 있으니, 이번 점수를 따로 보여 주고
// "반영됐다"고 말하지 않아야 한다. 보드 안의 내 줄은 ME로 표시한다.
it('marks my own row on the board as ME', async () => {
  vi.mocked(fetchMyRankingEntry).mockResolvedValue({ uid: 'top-3', displayName: 'Top3', score: 97, timeMs: 1000, stageId: 'stage1', cleared: false })
  await render()

  const items = [...host.querySelectorAll('li')]
  const mine = items.find((li) => li.textContent.includes('Top3'))
  expect(mine.textContent).toContain('ME')
  expect(items.filter((li) => li.textContent.includes('ME'))).toHaveLength(1)
})

it('shows the just-finished run when it did not beat my best on this board', async () => {
  useGameStore.setState({ rankingSubmission: { status: 'recorded', bestOn: ['daily'], uid: 'anon-me', anonymous: true, stageId: 'stage2', score: 518, timeMs: 396000, cleared: false, submittedAt: 1 } })
  vi.mocked(fetchMyRankingEntry).mockResolvedValue({ uid: 'top-0', displayName: 'Top0', score: 1036, timeMs: 633000, stageId: 'stage3', cleared: true })
  await render()

  const run = host.querySelector('[data-testid="ranking-this-run-row"]')
  expect(run).not.toBeNull()
  expect(run.textContent).toContain('이번 판')
  expect(run.textContent).toContain('518점')
  expect(host.textContent).toContain('내 최고 기록보다 낮아 순위가 그대로입니다')
  expect(host.textContent).not.toContain('랭킹에 반영됐습니다')
})

it('does not repeat the run when it became my best on this board', async () => {
  useGameStore.setState({ rankingSubmission: { status: 'recorded', bestOn: ['allTime', 'daily', 'weekly'], uid: 'anon-me', anonymous: true, stageId: 'stage2', score: 518, timeMs: 396000, cleared: false } })
  await render()

  expect(host.querySelector('[data-testid="ranking-this-run-row"]')).toBeNull()
  expect(host.textContent).toContain('랭킹에 반영됐습니다')
})
