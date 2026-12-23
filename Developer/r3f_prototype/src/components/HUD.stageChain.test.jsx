// @vitest-environment jsdom
// 2026-12-23: 스테이지 6을 보스까지 잡고 탈출해도 결과창에 스테이지 7로 가는 버튼이 없었다. 1부 마지막이라고 이어 가기를
// 막아 둔 줄이 스테이지 7·8 공개 뒤에도 남아 있었다(lib/stageConfig.js getNextStageId). 그래서 여기서는 공개 스테이지 목록
// (VISIBLE_STAGE_IDS) 전체를 돌며 「깬 뒤·죽은 뒤 어디로 갈 수 있는가」를 실제 스토어와 실제 결과창으로 확인한다.
// 스테이지를 더 공개하면 이 파일을 고치지 않아도 그 스테이지까지 돈다 — 그 길이 끊겨 있으면 여기서 걸린다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: vi.fn(async () => ({ written: [], skipped: [], failed: [] })) }))

import HUD from './HUD.jsx'
import { _setBusDriverCutClockForTests } from './BusDriverCut.jsx'
import { NIKUO_CUT_STAGE_ID } from './NikuoCut.jsx'
import { resetStage6ClearPanelHoldLedger } from './useStage6ClearPanelHold.js'
import { installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, updateFirebasePlayerProgress } from '../lib/firebaseProgress.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { getLocale, setLocale, t } from '../lib/i18n.js'
import { VISIBLE_STAGE_IDS } from '../lib/stageConfig.js'
import { _resetStage6StoryForTests } from '../lib/stage6StoryScene.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'

const nextPublic = (stageId) => VISIBLE_STAGE_IDS[VISIBLE_STAGE_IDS.indexOf(stageId) + 1] ?? null
const st = () => useGameStore.getState()
const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const hint = () => q('escape-continue-hint').textContent

let root, container, originalState, originalLocale, busClock, onGoToLobby, uidSeq = 0
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  originalState = st()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  _resetStage6StoryForTests()
  resetStage6ClearPanelHoldLedger()
  busClock = 50_000
  _setBusDriverCutClockForTests(() => busClock)
  onGoToLobby = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useGameStore.setState(originalState, true)
  useAuthStore.setState({ user: null, status: 'signedOut' })
  _resetFirebaseProgressForTests()
  _seedHydratedFirebaseProgressForTests()
  _resetStage6StoryForTests()
  _setBusDriverCutClockForTests(null)
  setLocale(originalLocale)
  resetRuntimeTime()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// 로그인 계정(메모리 안의 가짜 DB)으로 그 스테이지에 들어간다. 'first' = 앞 스테이지 보스 기록만, 'replay' = 이 스테이지도 이미 깬 계정.
function enterSignedIn(stageId, kind = 'first') {
  _seedHydratedFirebaseProgressForTests({ uid: `stage-chain-${++uidSeq}` })
  const previous = VISIBLE_STAGE_IDS[VISIBLE_STAGE_IDS.indexOf(stageId) - 1]
  updateFirebasePlayerProgress((p) => {
    if (previous) p.records[`${previous}BossDefeats`] = 1
    if (kind === 'replay') Object.assign(p.records, { [`${stageId}BossDefeats`]: 2, [`${stageId}Clears`]: 2 })
  })
  installProgressTransactionTestClient()
  expect(st().resetGame(stageId)).toBe(true)
  act(() => root.render(<HUD onGoToLobby={onGoToLobby} onGoToTitle={() => {}} onOpenCoinShop={() => {}} />))
}

// 이번 판: (보스 처치) → 탈출구가 열림 → 탈출.
function escapeStage({ boss }) {
  setRuntimeElapsedMs(215_000)
  act(() => {
    useGameStore.setState({ elapsedMs: 215_000 })
    if (boss) {
      st().spawnBoss()
      expect(st().recordBossDefeat()).toBe(true)
    }
    st().activateEscapePortal()
    expect(st().clearStage()).toBe(true)
  })
}

// 결과창 앞의 장면을 뜨는 순서대로 넘긴다(결승 테이프 기다림·구출 장면·1부 엔딩·니쿠오·버스 기사). 탈것은 모두 「타지 않습니다」.
const SCENE_BUTTONS = ['stage6-story-skip', 'part1-ending-skip', 'nikuo-cut-no', 'nikuo-cut-skip', 'bus-driver-cut-no', 'bus-driver-cut-skip']
function passScenes() {
  for (let i = 0; i < 12; i += 1) {
    act(() => { vi.advanceTimersByTime(1_000) })
    busClock += 1_000
    const id = SCENE_BUTTONS.find(q)
    if (!id) return
    act(() => q(id).click())
  }
  throw new Error('a scene before the result screen never ends')
}
function expectResultInFront() {
  expect(onGoToLobby).not.toHaveBeenCalled()
  expect(q('escape-success-screen').style.visibility).not.toBe('hidden')
  expect(q('escape-success-screen').getAttribute('aria-hidden')).toBeNull()
}
const tapContinue = () => act(async () => {
  q('escape-continue-next-stage').click()
  await vi.advanceTimersByTimeAsync(50)
})

describe.each(VISIBLE_STAGE_IDS)('%s: where the result screen leads', (stageId) => {
  const next = nextPublic(stageId)
  // Terry 2026-11-22: 니쿠오 컷의 두 선택은 모두 로비로 끝난다(결과창 없음). 다음 스테이지는 로비에서 연다.
  const endsInLobby = stageId === NIKUO_CUT_STAGE_ID

  it.each(['first', 'replay'])('boss killed (%s clear): the next public stage is one tap away and really starts', async (kind) => {
    enterSignedIn(stageId, kind)
    escapeStage({ boss: true })
    passScenes()
    if (endsInLobby) {
      expect(onGoToLobby).toHaveBeenCalledTimes(1)
      expect(q('escape-continue-next-stage')).toBeNull()
      expect(st().resetGame(next)).toBe(true)
      return
    }
    expectResultInFront()
    if (!next) {
      expect(q('escape-continue-next-stage')).toBeNull()
      expect(hint()).toBe(t('hud.continuousRunComplete'))
      return
    }
    expect(hint()).toBe(t('hud.continueScoreHint'))
    const total = st().escapeResult.totalScore
    await tapContinue()
    expect(st()).toMatchObject({ phase: 'playing', currentStageId: next, continuousScoreBase: total, bossDefeated: false })
    expect(onGoToLobby).not.toHaveBeenCalled()
  })

  it('escaped without the boss: no next-stage button, and the screen says why', () => {
    enterSignedIn(stageId)
    escapeStage({ boss: false })
    passScenes()
    expect(q('escape-continue-next-stage')).toBeNull()
    if (endsInLobby) { expect(onGoToLobby).toHaveBeenCalledTimes(1); return }
    expectResultInFront()
    expect(hint()).toBe(t(next ? 'hud.bossRequiredForNextStage' : 'hud.continuousRunComplete'))
  })

  it('died: 「다시시작」 opens the same stage again', () => {
    enterSignedIn(stageId)
    act(() => st().killPlayer('test'))
    act(() => { vi.advanceTimersByTime(5_000) })
    expect(q('escape-continue-next-stage')).toBeNull()
    const restart = [...q('result-primary-actions').querySelectorAll('button')].find((button) => button.textContent === t('hud.restart'))
    act(() => restart.click())
    expect(st()).toMatchObject({ phase: 'playing', currentStageId: stageId, bossDefeated: false })
  })

  it('never says "coming soon" on the result screen in ko/en/ja', () => {
    enterSignedIn(stageId)
    escapeStage({ boss: true })
    passScenes()
    for (const locale of ['ko', 'en', 'ja']) {
      act(() => setLocale(locale))
      expect(container.textContent, locale).not.toMatch(/준비 ?중|coming soon|準備中/i)
      expect(q('escape-continue-next-stage')?.textContent ?? null, locale).toBe(next && !endsInLobby ? t('hud.continueNextStage') : null)
      // 띄어쓰기 없는 일본어 안내문은 이 줄바꿈 규칙이 없으면 좁은 화면에서 결과창 밖으로 잘린다.
      if (!endsInLobby) expect(q('escape-continue-hint').style.overflowWrap, locale).toBe('anywhere')
    }
  })
})

it('one run walks from the stage after the Nikuo choice to the last public stage with the result button alone', async () => {
  const start = nextPublic(NIKUO_CUT_STAGE_ID)
  enterSignedIn(start)
  const visited = [start]
  for (;;) {
    escapeStage({ boss: true })
    passScenes()
    expectResultInFront()
    if (!q('escape-continue-next-stage')) break
    await tapContinue()
    expect(visited).not.toContain(st().currentStageId)
    visited.push(st().currentStageId)
  }
  expect(visited).toEqual(VISIBLE_STAGE_IDS.slice(VISIBLE_STAGE_IDS.indexOf(start)))
})
