// 2026-12-05 폰(로그인) 실측: 결과 화면 238점/00:58, 랭킹 239점/0:59. 결과 화면은 스토어 elapsedMs(10Hz
// 스냅숏)를, 제출은 런타임 시계를 읽어서 초 경계 근처에서 죽으면 1초가 갈렸다. 런 종료 순간 스냅숏을
// 런타임 값에 맞춰 화면과 제출이 같은 숫자를 쓰는지 고정한다.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const ranking = vi.hoisted(() => ({ submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: ranking.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: ranking.identity }))
import { useGameStore } from './useGameStore.js'
import { useAuthStore } from './useAuthStore.js'
import { _resetFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getRuntimeElapsedMs, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { getRankingScore } from '../lib/rankingScorePolicy.js'

beforeEach(() => {
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null })
  ranking.submit.mockReset().mockResolvedValue({ written: ['allTime'], skipped: [], failed: [] })
  ranking.identity.mockReset().mockResolvedValue({ uid: 'guest', isAnonymous: true })
})
afterEach(() => vi.clearAllMocks())

it('death just past a second boundary: the result-screen clock/score equal the submitted ranking run', async () => {
  useGameStore.getState().resetGame('stage1')
  await new Promise((resolve) => setTimeout(resolve, 20)) // 입장 0점 등록(있으면)이 끝나길 기다린다
  ranking.submit.mockClear()
  // 마지막 10Hz 공개는 58.95초, 런타임 시계는 그 뒤 59.01초까지 갔다(공개 전).
  useGameStore.setState({ elapsedMs: 58_950 })
  setRuntimeElapsedMs(59_010)

  const player = useGameStore.getState().player
  useGameStore.getState().damagePlayer(player.hp + 1, { ignoreInvulnerability: true })
  expect(useGameStore.getState().phase).toBe('gameover')

  await vi.waitFor(() => expect(ranking.submit).toHaveBeenCalledTimes(1))
  const submitted = ranking.submit.mock.calls[0][1]
  const s = useGameStore.getState()
  expect(s.elapsedMs).toBe(getRuntimeElapsedMs(s.elapsedMs))
  expect(Math.floor(s.elapsedMs / 1000)).toBe(Math.floor(submitted.timeMs / 1000))
  // HUD.jsx liveScore(게임오버 최종 점수)와 같은 식
  const displayed = (s.continuousScoreBase ?? 0) + getRankingScore({
    stageId: s.currentStageId, survivalSeconds: Math.floor(s.elapsedMs / 1000), cleared: false, bossBonus: s.bossBonus,
  })
  expect(displayed).toBe(submitted.score)
  expect(submitted).toMatchObject({ stageId: 'stage1', timeMs: 59_010, score: 59 })
})
