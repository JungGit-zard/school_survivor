// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, getFirebaseProgressRuntimeSnapshot } from '../lib/firebaseProgress.js'
import { seedStageEntryForTests, installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import { getRankingScore } from '../lib/rankingScorePolicy.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { isStageVisible } from '../lib/stageConfig.js'
import { _resetStage6StoryForTests, markStage6StorySeen } from '../lib/stage6StoryScene.js'

// Release entry boundary (a8ddfe0c, 1fcfc848): the last visible stage is the final escape until more ship.
const itWhenStage5Released = isStageVisible('stage5') ? it : it.skip

let root, container, originalState, originalLocale
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  useGameStore.getState().resetGame('stage1')
  useGameStore.setState({ phase: 'playing', elapsedMs: 240_000 })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useGameStore.setState(originalState, true)
  _seedHydratedFirebaseProgressForTests()
  _resetStage6StoryForTests()
  setLocale(originalLocale)
  vi.unstubAllGlobals()
})

function renderSuccess(props = {}) {
  act(() => {
    useGameStore.getState().clearStage()
    root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} {...props} />)
  })
}

describe('escape success choices', () => {
  it('offers only the lobby after a no-boss exit escape, without guest progress writes', async () => {
    const remoteBefore = getFirebaseProgressRuntimeSnapshot()
    renderSuccess()
    const score = getRankingScore({ stageId: 'stage1', survivalSeconds: 240, cleared: true })
    const actions = container.querySelector('[data-testid="result-primary-actions"]')
    // 2026-10-28 Terry: 보스 미처치 탈출구 탈출은 깨진 "다음 스테이지" 버튼 대신 로비만 보인다.
    expect([...actions.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      '다른 스테이지 선택', '로비에서 쉬기',
    ])
    expect(container.querySelector('[data-testid="escape-continue-next-stage"]')).toBeNull()
    expect(container.querySelector('[data-testid="escape-continue-hint"]').textContent).toBe('보스를 쓰러뜨려야 다음 스테이지로 이어 갈 수 있어요. 로비로 돌아가세요.')
    expect(container.querySelector('#escape-success-title').textContent).toBe('탈출 성공')
    expect(container.querySelector('[data-testid="escape-total-score"]').textContent).toContain(String(score))
    expect(container.querySelector('[data-testid="escape-success-screen"] img').getAttribute('src')).toContain('escape_success.webp')
    expect(useGameStore.getState()).toMatchObject({ phase: 'cleared', currentStageId: 'stage1' })
    expect(await useGameStore.getState().continueToNextStage()).toBe(false)
    expect(useGameStore.getState()).toMatchObject({ phase: 'cleared', currentStageId: 'stage1' })
    expect(getFirebaseProgressRuntimeSnapshot()).toEqual(remoteBefore)
  })

  // Stage 3은 이어 가기 대신 니쿠오 컷 → 탑니다/타지 않습니다 → 로비(Terry 2026-11-22). HUD.nikuoCut.test.jsx 참고.
  it('never offers next-stage continuation on a Stage 3 boss-defeat escape (Nikuo cut owns the exit)', () => {
    useGameStore.setState({ currentStageId: 'stage3', phase: 'playing', elapsedMs: 240_000, bossDefeated: true, continuousScoreBase: 0 })
    renderSuccess()
    expect(container.querySelector('[data-testid="escape-continue-next-stage"]')).toBeNull()
    // 결과창 대신 화이트아웃 → 니쿠오 컷(화이트아웃 타이밍은 HUD.nikuoCut.test.jsx).
    expect(container.querySelector('[data-testid="nikuo-whiteout"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="escape-success-screen"]').style.visibility).toBe('hidden')
  })

  it.each(['stage1', 'stage2'])('continues a guest %s run into the next stage after this run boss defeat', async (stageId) => {
    // 게스트는 계정 records가 {}라 예전에는 보스를 잡아도 버튼이 비활성(=진행 불가)이었다.
    useGameStore.setState({ currentStageId: stageId, phase: 'playing', elapsedMs: 240_000, bossDefeated: true, continuousScoreBase: 0 })
    renderSuccess()
    const next = container.querySelector('[data-testid="escape-continue-next-stage"]')
    expect(next).not.toBeNull()
    expect(next.disabled).toBe(false)
    expect(container.querySelector('[data-testid="escape-continue-hint"]').textContent).toBe('계속하면 지금 점수가 다음 스테이지로 이어져요.')
    await act(async () => next.click())
    const expectedNext = { stage1: 'stage2', stage2: 'stage3' }[stageId]
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: expectedNext, bossDefeated: false })
  })

  // 2026-12-09 Terry: 타이틀 버튼이 있는 결과창의 로비/타이틀 출구는 한 번 더 확인받는다.
  it.each(['다른 스테이지 선택', '로비에서 쉬기'])('returns through the existing lobby callback for %s after the confirm', (label) => {
    const onGoToLobby = vi.fn()
    renderSuccess({ onGoToLobby })
    const button = [...container.querySelector('[data-testid="result-primary-actions"]').querySelectorAll('button')].find((item) => item.textContent === label)
    act(() => button.click())
    expect(onGoToLobby).not.toHaveBeenCalled()
    const confirm = container.querySelector('[data-testid="result-exit-confirm"]')
    expect(confirm.getAttribute('role')).toBe('dialog')
    expect(confirm.textContent).toContain('정말 로비로 돌아갈까요?')
    act(() => container.querySelector('[data-testid="result-exit-go"]').click())
    expect(onGoToLobby).toHaveBeenCalledOnce()
    useGameStore.getState().resetGame('stage1')
    expect(useGameStore.getState().continuousScoreBase).toBe(0)
  })

  // 2026-11-29 Terry: 로비로 나가는 버튼 밑에 항상 "타이틀로 돌아가기".
  it('puts "back to title" right under the lobby buttons and routes it to the title callback', () => {
    const onGoToLobby = vi.fn()
    const onGoToTitle = vi.fn()
    renderSuccess({ onGoToLobby, onGoToTitle })
    const actions = container.querySelector('[data-testid="result-primary-actions"]')
    expect([...actions.querySelectorAll('button')].map((button) => button.textContent)).toEqual([
      '다른 스테이지 선택', '로비에서 쉬기', '타이틀로 돌아가기',
    ])
    act(() => actions.querySelector('[data-testid="escape-to-title"]').click())
    expect(onGoToTitle).not.toHaveBeenCalled()
    expect(container.querySelector('[data-testid="result-exit-confirm"]').textContent).toContain('타이틀로 돌아갈까요?')
    act(() => container.querySelector('[data-testid="result-exit-go"]').click())
    expect(onGoToTitle).toHaveBeenCalledOnce()
    expect(onGoToLobby).not.toHaveBeenCalled()
  })

  it('cancel (button or Escape) closes the exit confirm and keeps the escape result screen as it was', () => {
    const onGoToLobby = vi.fn()
    const onGoToTitle = vi.fn()
    renderSuccess({ onGoToLobby, onGoToTitle })
    const scoreBefore = container.querySelector('[data-testid="escape-total-score"]').textContent
    act(() => container.querySelector('[data-testid="escape-rest-in-lobby"]').click())
    expect(container.querySelector('[data-testid="escape-success-screen"]').getAttribute('aria-hidden')).toBe('true')
    // 취소 버튼이 먼저 포커스를 받는다(실수로 Enter를 눌러도 나가지 않게).
    expect(document.activeElement).toBe(container.querySelector('[data-testid="result-exit-cancel"]'))
    act(() => container.querySelector('[data-testid="result-exit-cancel"]').click())
    expect(container.querySelector('[data-testid="result-exit-confirm"]')).toBeNull()
    expect(container.querySelector('[data-testid="escape-success-screen"]').getAttribute('aria-hidden')).toBeNull()
    expect(container.querySelector('[data-testid="escape-total-score"]').textContent).toBe(scoreBefore)

    act(() => container.querySelector('[data-testid="escape-to-title"]').click())
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('[data-testid="result-exit-confirm"]')).toBeNull()
    expect(useGameStore.getState().phase).toBe('cleared')
    expect(onGoToLobby).not.toHaveBeenCalled()
    expect(onGoToTitle).not.toHaveBeenCalled()
  })

  itWhenStage5Released('continues Stage4 into the explicitly approved Stage5 and preserves cumulative score', async () => {
    _seedHydratedFirebaseProgressForTests({uid:crypto.randomUUID()})
    seedStageEntryForTests('stage4')
    seedStageEntryForTests('stage5')
    installProgressTransactionTestClient()
    useGameStore.getState().resetGame('stage4')
    // b3fada83: the continue button needs this run's boss defeat.
    useGameStore.setState({ phase: 'playing', elapsedMs: 100_000, continuousScoreBase: 500, bossAliveCount: 1 })
    // 처치 순간 이번 스테이지 점수(100초 + 180) = 280 -> 보스 보너스 56으로 고정(Terry 2026-11-21, 이월 500은 고정).
    expect(useGameStore.getState().recordBossDefeat()).toBe(true)
    renderSuccess()
    const { bossBonus } = useGameStore.getState()
    expect(bossBonus).toBe(56)
    // 탈출 15%는 이번 스테이지 점수(336)에만 붙는다: 500 + 336 + 50 = 886.
    const score = getRankingScore({ stageId: 'stage4', survivalSeconds: 100, cleared: true, bossBonus, carriedScore: 500 })
    expect(score).toBe(886)
    const next = [...container.querySelector('[data-testid="result-primary-actions"]').querySelectorAll('button')].find((button) => button.textContent === '다음 스테이지 계속')
    expect(next).toBeDefined()
    expect(container.querySelector('[data-testid="escape-total-score"]').textContent).toContain(score.toLocaleString())
    await act(async () => next.click())
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage5', continuousScoreBase: score })
  })

  // Stage 6 = 1부 완결 문구 한 줄 + 다른 스테이지와 같은 안내. 보스를 못 잡고 나온 판이라 이어 가기는 없고 이유를 알려 준다(2026-12-23).
  it.each(['stage6'])('shows the cumulative Part 1 escape at %s and why it cannot continue without the boss', (stageId) => {
    _seedHydratedFirebaseProgressForTests({uid:crypto.randomUUID()})
    // 결과창 자체를 본다 — Stage 6 스토리 컷(한 번만)은 이미 본 플레이어로 둔다(컷은 HUD.stage6StoryCut.test.jsx).
    _resetStage6StoryForTests()
    markStage6StorySeen()
    seedStageEntryForTests(stageId)
    installProgressTransactionTestClient()
    useGameStore.getState().resetGame(stageId)
    useGameStore.setState({ phase: 'playing', elapsedMs: 100_000, continuousScoreBase: 500 })
    renderSuccess()
    expect(container.textContent).not.toContain('다음 스테이지 계속')
    expect(stageId).toBe('stage6')
    expect(container.textContent).not.toContain('모든 스테이지를 탈출했어요!')
    expect(container.querySelector('[data-testid="part1-complete-line"]').textContent).toBe('1부 완결! 좀비학교를 빠져나왔어요.')
    expect(container.querySelector('[data-testid="escape-continue-hint"]').textContent).toBe('보스를 쓰러뜨려야 다음 스테이지로 이어 갈 수 있어요. 로비로 돌아가세요.')
    expect(container.querySelector('[data-testid="escape-total-score"]').textContent).toContain(getRankingScore({ stageId, survivalSeconds: 100, cleared: true, carriedScore: 500 }).toLocaleString())
    expect(container.querySelector('section').style.overflowY).toBe('auto')
    expect(container.querySelector('section').style.maxHeight).toBe('100%')
    expect(container.querySelector('details').open).toBe(false)
  })
})
