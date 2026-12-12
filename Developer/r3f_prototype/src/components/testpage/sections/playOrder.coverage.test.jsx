// @vitest-environment jsdom
// 「플레이 순서 (큰 단위)」 섹션(Terry 2026-12-12): 게임 순서대로 스테이지와 스테이지 사이 단위가 빠짐없이 있고, 버튼이 모두
// 올바르며, 사이 단위는 실제 흐름(탈출 → 장면 → 탈것/판 → 돌아갈 곳)으로 들어간다. 샌드박스 판이 아니면 동작은 전부 false다.
// 테스트 세션 + 프로덕션 빌드(QA 앱·/test와 같은 조건)로 돌린다.
import { act } from 'react'
import { createRoot } from 'react-dom/client'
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
import { _resetStage6StoryForTests } from '../../../lib/stage6StoryScene.js'
import { BIKE_BEACH_LEG_STAGE_ID } from '../../../lib/slteraRacerBonus.js'
import { STAGE_CONFIGS, getStageConfig, isStageVisible } from '../../../lib/stageConfig.js'
import { qaTestActions } from '../../../lib/qaTestActions.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { useAuthStore } from '../../../store/useAuthStore.js'
import { ALL_BUTTONS, SECTION_ORDER, buttonsForSection, isDisabledButton, validateButtons } from './index.js'
import playOrder, { ESCAPE_LEAD_SEC, PLAY_ORDER_UNITS, flowActions } from './playOrder.js'
import { RUN_OVERLAY_LOADERS, armRunOverlay, clearRunOverlay, getRunOverlay, shouldShowRunOverlay } from '../runOverlay.js'
import RunOverlayHost from '../RunOverlayHost.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const MASTER = { uid: 'master-uid', email: 'zard5388@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }
const EXPECTED_ORDER = [
  'stage1', 'stage2', 'stage3', 'sltera-run', 'stage4', 'stage5', 'bike-beach', 'stage6', 'part1-ending', 'bike-ride',
  'stage7', 'stage8', 'bus-game', 'stage9', 'stage10',
]
const byId = (id) => ALL_BUTTONS.find((b) => b.id === id)
const s = () => useGameStore.getState()

// TestPage.press('run')와 같은 순서: 시작(start 또는 startTestRun) → then.
function pressRun(id) {
  const b = byId(id)
  const ok = typeof b.start === 'function' ? b.start(qaTestActions) : qaTestActions.startTestRun(b.run.stageId, b.run)
  expect(ok, id).toBe(true)
  b.then?.(qaTestActions)
}
function letRunPlay(ms = 2000) {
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
  clearRunOverlay()
  useAuthStore.setState({ user: MASTER, status: 'signedIn', progressStatus: 'idle' })
  mocks.update.mockReset()
})
afterEach(() => {
  clearRunOverlay()
  vi.useRealTimers()
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
})

describe('play order section: coverage', () => {
  it('is the first section and lists every stage plus every between-stage unit in play order', () => {
    expect(SECTION_ORDER[0]).toEqual({ id: 'play-order', ko: '플레이 순서 (큰 단위)' })
    expect(PLAY_ORDER_UNITS.map((u) => u.key)).toEqual(EXPECTED_ORDER)
    expect(PLAY_ORDER_UNITS.map((u) => u.no)).toEqual(EXPECTED_ORDER.map((_, i) => i + 1))
    // 모든 스테이지가 한 번씩 스테이지 단위로 있다.
    const stageUnits = PLAY_ORDER_UNITS.filter((u) => u.type === 'stage').map((u) => u.stageId)
    expect([...stageUnits].sort()).toEqual(Object.keys(STAGE_CONFIGS).sort())
    // 사이 단위의 자리는 코드 상수에서 온다: 바이크 해변 런은 BIKE_BEACH_LEG_STAGE_ID 바로 뒤.
    const beach = PLAY_ORDER_UNITS.findIndex((u) => u.key === 'bike-beach')
    expect(PLAY_ORDER_UNITS[beach - 1].stageId).toBe(BIKE_BEACH_LEG_STAGE_ID)
  })

  it('every unit has one or two buttons, all valid, all in the section, grouped and numbered in order', () => {
    expect(validateButtons(playOrder)).toEqual([])
    expect(validateButtons(ALL_BUTTONS)).toEqual([])
    for (const unit of PLAY_ORDER_UNITS) {
      expect(unit.buttons.length, unit.key).toBeGreaterThanOrEqual(1)
      expect(unit.buttons.length, unit.key).toBeLessThanOrEqual(2)
    }
    const listed = buttonsForSection('play-order')
    expect(listed).toHaveLength(playOrder.length)
    expect(listed.map((b) => b.group)).toEqual(PLAY_ORDER_UNITS.flatMap((u) => u.buttons.map(() => `${u.no}. ${u.ko}`)))
    for (const b of listed) expect(b.ko, b.id).toMatch(/[가-힣]/)
    expect(buttonsForSection('play-order', { inRun: true })).toEqual([])
  })

  it('each stage unit starts that stage from the beginning (with its opening lines when it has them); drafts say 초안', () => {
    for (const unit of PLAY_ORDER_UNITS.filter((u) => u.type === 'stage')) {
      const [b] = unit.buttons
      expect(b).toMatchObject({ kind: 'run', run: { stageId: unit.stageId } })
      expect(b.run.startSec ?? 0).toBe(0)
      expect(isDisabledButton(b), b.id).toBe(false)
      expect(b.badge, b.id).toBe(isStageVisible(unit.stageId) ? undefined : '초안')
    }
    expect(byId('po:stage:stage1').run.intro).toBe(true)
  })

  it('only the real-escape 6→7 bike leg is grey (with a reason); the still-unreleased 6→7 cut is marked 미공개 (the S5 beach leg went public in 1352c182)', () => {
    const grey = playOrder.filter(isDisabledButton)
    expect(grey.map((b) => b.id)).toEqual(['po:bike-ride:escape'])
    expect(grey[0].reason).toMatch(/[가-힣]/)
    for (const id of ['po:bike-ride:scene']) expect(byId(id).badge, id).toBe('미공개')
    for (const id of ['po:bike-beach:escape', 'po:bike-beach:scene', 'po:sltera-run:escape', 'po:part1-ending:escape', 'po:bus-game:escape', 'po:bus-game:direct']) expect(byId(id).badge, id).toBeUndefined()
  })

  it('escape jumps start that stage a few seconds before its exit opens', () => {
    for (const [id, stageId] of [['po:sltera-run:escape', 'stage3'], ['po:bike-beach:escape', 'stage5'], ['po:part1-ending:escape', 'stage6'], ['po:bus-game:escape', 'stage8']]) {
      expect(byId(id).run, id).toEqual({ stageId, startSec: getStageConfig(stageId).escapePortalSec - ESCAPE_LEAD_SEC })
    }
  })
})

describe('play order section: flows in the test session', () => {
  it('Stage 3 escape: sandbox run near the exit, escapes once playing → the HUD Nikuo cut stage; no overlay, no writes', () => {
    pressRun('po:sltera-run:escape')
    expect(s()).toMatchObject({ qaSandboxRun: true, currentStageId: 'stage3', phase: 'playing' })
    letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', currentStageId: 'stage3', rankingRun: null })
    expect(getRunOverlay()).toBeNull()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('Stage 5 escape: the beach scene is armed on the run and shows once the stage is cleared', () => {
    pressRun('po:bike-beach:escape')
    expect(getRunOverlay()).toMatchObject({ key: 'bike-beach', gameKey: s().gameKey })
    expect(shouldShowRunOverlay(s())).toBe(false) // 아직 판 중
    letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', currentStageId: 'stage5', deferredStageResult: null, rankingRun: null })
    expect(shouldShowRunOverlay(s())).toBe(true)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('c-s5-bike takes the same path as the play-order unit', () => {
    pressRun('c-s5-bike')
    letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', currentStageId: 'stage5' })
    expect(getRunOverlay()?.key).toBe('bike-beach')
  })

  it('Stage 8 escape: the bus driver offer shows; boarding starts the sandbox bus round and hides the offer', () => {
    pressRun('po:bus-game:escape')
    letRunPlay()
    expect(s()).toMatchObject({ phase: 'cleared', currentStageId: 'stage8' })
    expect(getRunOverlay()?.key).toBe('bus-offer')
    expect(shouldShowRunOverlay(s())).toBe(true)
    expect(flowActions.boardBus()).toBe(true)
    expect(s()).toMatchObject({ qaSandboxRun: true, phase: 'cleared', busRampage: { active: true } })
    expect(shouldShowRunOverlay(s())).toBe(false)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('a scene armed on one run never shows on the next run', () => {
    pressRun('po:bike-beach:escape')
    const armedKey = getRunOverlay().gameKey
    pressRun('po:stage:stage5')
    expect(s().gameKey).not.toBe(armedKey)
    letRunPlay()
    qaTestActions.clearNow()
    expect(shouldShowRunOverlay(s())).toBe(false)
  })

  it('the overlay host shows the real beach Nikuo cut over the cleared run; 타지 않습니다 lifts it and writes nothing', async () => {
    pressRun('po:bike-beach:escape')
    letRunPlay()
    vi.useRealTimers()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const q = (sel) => host.querySelector(sel)
    await act(async () => { root.render(<RunOverlayHost />) })
    await act(async () => { await RUN_OVERLAY_LOADERS['bike-beach'](); await new Promise((r) => setTimeout(r, 20)) })
    expect(q('[data-testid="qa-run-overlay"]')?.getAttribute('data-overlay')).toBe('bike-beach')
    expect(q('[data-testid="nikuo-whiteout"]')).not.toBeNull()
    // 화이트아웃(500ms) 뒤 니쿠오 한 줄 → 건너뛰기 → 탑니다/타지 않습니다.
    await act(async () => { await new Promise((r) => setTimeout(r, 650)) })
    expect(q('[data-testid="nikuo-cut-line"]')).not.toBeNull()
    await act(async () => { q('[data-testid="nikuo-cut-skip"]').click() })
    expect(q('[data-testid="nikuo-cut-yes"]')).not.toBeNull()
    await act(async () => { q('[data-testid="nikuo-cut-no"]').click() })
    expect(getRunOverlay()).toBeNull()
    expect(q('[data-testid="qa-run-overlay"]')).toBeNull()
    expect(s()).toMatchObject({ phase: 'cleared', currentStageId: 'stage5', deferredStageResult: null, rankingRun: null })
    expect(mocks.update).not.toHaveBeenCalled()
    act(() => root.unmount())
    host.remove()
  })
})

describe('play order section: scenes load', () => {
  it('every overlay scene and every scene button resolves to a component', async () => {
    vi.useRealTimers()
    for (const load of Object.values(RUN_OVERLAY_LOADERS)) expect(typeof (await load()).default).toBe('function')
    for (const b of playOrder.filter((x) => x.kind === 'view')) expect(typeof (await b.view()).default, b.id).toBe('function')
  })
})

describe('play order section: write-dead guard', () => {
  it('outside a sandbox run every in-run action returns false and changes nothing', () => {
    useGameStore.setState({ qaSandboxRun: false, phase: 'playing', currentStageId: 'stage5', busRampage: null })
    const before = { phase: s().phase, busRampage: s().busRampage, gameKey: s().gameKey }
    expect(flowActions.escape()).toBe(false)
    expect(flowActions.escapeThenScene()).toBe(false)
    expect(flowActions.escapeThenScene('bike-beach')).toBe(false)
    expect(flowActions.boardBus()).toBe(false)
    expect(armRunOverlay('bike-beach')).toBe(false)
    expect(armRunOverlay('bus-offer')).toBe(false)
    // 걸린 것도 없고, 아무 판도 바뀌지 않았다.
    vi.advanceTimersByTime(5000)
    expect(getRunOverlay()).toBeNull()
    expect({ phase: s().phase, busRampage: s().busRampage, gameKey: s().gameKey }).toEqual(before)
    expect(shouldShowRunOverlay({ ...s(), phase: 'cleared' }, { key: 'bike-beach', gameKey: s().gameKey })).toBe(false)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('unknown scenes are refused even in a sandbox run', () => {
    expect(qaTestActions.startTestRun('stage5')).toBe(true)
    expect(armRunOverlay('nope')).toBe(false)
    expect(getRunOverlay()).toBeNull()
  })
})
