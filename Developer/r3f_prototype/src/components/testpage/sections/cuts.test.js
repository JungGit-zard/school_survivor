// @vitest-environment jsdom
// 테스트 페이지 P4 흐름(테스트 세션 + 프로덕션 빌드): 목록 버튼이 샌드박스 판을 열고, 판이 돌기 시작한 뒤에만 장면을 부른다.
// c-s6-finale(스6 탈출 → 구출 컷 → 1부 엔딩)는 계정 진행도(updateFirebasePlayerProgress)에 한 번도 닿지 않는다(H22).
// 결과창 카드 버튼은 화면 칸만 채운다(해금·저장 없음).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ update: vi.fn() }))
vi.mock('../../../lib/testSession.js', () => ({
  isTestSession: () => true,
  isTestSessionPathname: (p) => p === '/test' || p === '/test/',
  isQaAppBuild: () => false,
  _setTestSessionForTests: () => {},
}))
vi.mock('../../../lib/analytics.js', () => ({ trackEvent: vi.fn() }))
vi.mock('../../../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: vi.fn(async () => ({ written: [], skipped: [], failed: [] })) }))
vi.mock('../../../lib/firebaseProgress.js', async (original) => ({ ...(await original()), updateFirebasePlayerProgress: mocks.update }))

import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../../../lib/firebaseProgress.js'
import { advanceRuntimeTime } from '../../../lib/gameRuntimeTime.js'
import { markStage6StorySeen, _resetStage6StoryForTests } from '../../../lib/stage6StoryScene.js'
import { qaTestActions } from '../../../lib/qaTestActions.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { useAuthStore } from '../../../store/useAuthStore.js'
import { ALL_BUTTONS } from './index.js'
import { RESULT_OUTFIT_ID, RESULT_WEAPON_ID } from './runUi.js'

const MASTER = { uid: 'master-uid', email: 'zard5388@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }
const byId = (id) => ALL_BUTTONS.find((b) => b.id === id)
const s = () => useGameStore.getState()

// TestPage.press('run')와 같은 순서: 시작 → then. 그다음 판이 돈 것처럼 런타임 시계를 흘리고 타이머를 돌린다.
function pressRun(id) {
  const b = byId(id)
  expect(qaTestActions.startTestRun(b.run.stageId, b.run), id).toBe(true)
  b.then?.(qaTestActions)
}
function letRunPlay(ms = 1000) {
  advanceRuntimeTime(ms)
  vi.advanceTimersByTime(500)
}

let originalState
beforeEach(() => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('PROD', true)
  vi.useFakeTimers()
  originalState = s()
  _resetFirebaseProgressForTests()
  _seedHydratedFirebaseProgressForTests()
  _resetStage6StoryForTests()
  useAuthStore.setState({ user: MASTER, status: 'signedIn', progressStatus: 'idle' })
  mocks.update.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
})

describe('P4 run flows in the test session', () => {
  it('c-s6-finale: stage 6 sandbox escapes only after the run is playing, and never touches account progress', () => {
    pressRun('c-s6-finale')
    expect(s()).toMatchObject({ qaSandboxRun: true, currentStageId: 'stage6', phase: 'playing' })
    vi.advanceTimersByTime(2000)
    expect(s().phase).toBe('playing') // 시계가 흐르기 전(셰이더 준비 중)에는 기다린다
    letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', escapePortalActive: true, rankingRun: null })
    // HUD의 Stage6StoryCut이 끝날 때 부르는 것과 같은 호출.
    expect(markStage6StorySeen()).toBe(false)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('c-nikuo:full clears stage 3 so the HUD shows the Nikuo cut', () => {
    pressRun('c-nikuo:full')
    letRunPlay()
    expect(s()).toMatchObject({ currentStageId: 'stage3', phase: 'cleared', qaSandboxRun: true })
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('a scheduled scene is dropped when the tester restarts or quits first', () => {
    pressRun('u-death')
    expect(qaTestActions.restartRun()).toBe(true)
    letRunPlay()
    expect(s().phase).toBe('playing')
    pressRun('u-escape')
    expect(qaTestActions.quitToList()).toBe(true)
    letRunPlay()
    expect(s().phase).toBe('paused')
  })

  it('run-ui list buttons reach their screens', async () => {
    pressRun('u-lowhp'); letRunPlay()
    expect(s().player.hp / s().player.maxHp).toBeLessThan(0.3)
    pressRun('u-portal'); letRunPlay()
    expect(s().escapePortalActive).toBe(true)
    pressRun('u-pause:away'); letRunPlay()
    expect(s()).toMatchObject({ phase: 'paused', pauseSource: 'auto' })
    pressRun('u-bag'); letRunPlay()
    expect(s()).toMatchObject({ phase: 'paused', pauseSource: 'quest' })
    pressRun('u-death'); letRunPlay()
    expect(s().phase).toBe('gameover')
    pressRun('u-boss-warn')
    expect(s().elapsedMs).toBe(146000)
  })

  it('student dialogue opens with a real stage line and the chosen reward', async () => {
    vi.useRealTimers()
    expect(qaTestActions.startTestRun('stage1')).toBe(true)
    const gold = byId('u-student:gold-now')
    expect(await gold.action({})).toBe(true)
    expect(s()).toMatchObject({ phase: 'paused', pauseSource: 'dialogue', studentDialogue: { reward: { type: 'gold' } } })
    expect(s().studentDialogue.dialogueId).not.toBe('dialogue.unavailable')
  })

  it('result cards are display-only: the run ends as a sandbox and only the card fields are filled', () => {
    expect(RESULT_WEAPON_ID).toBeTruthy()
    expect(RESULT_OUTFIT_ID).toBeTruthy()
    const goldBefore = s().goldTotal
    pressRun('u-result-weapon'); letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', newlyUnlockedWeaponIds: [RESULT_WEAPON_ID] })
    pressRun('u-result-outfit'); letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', newlyUnlockedOutfitIds: [RESULT_OUTFIT_ID] })
    expect(s().goldTotal).toBe(goldBefore)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
