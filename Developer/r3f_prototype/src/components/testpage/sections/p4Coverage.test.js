// @vitest-environment jsdom
// 테스트 페이지 P4(판 화면·결과 / 컷·탈것·특수 모드 / 메타 보기 / 링크) 커버리지와 T7(랭킹 치트 차단).
// - 커버리지: P4 항목이 모두 버튼으로 있다. 스테이지 랭킹은 VISIBLE_STAGE_IDS마다, 계정 카드 6상태, 레이서 2코스,
//   슬테라 스테이지마다. 기다리는 항목은 회색(준비중·불가)과 한 줄 이유.
// - T7: 샌드박스 판이 아닌 일반 판에서는 P4 동작이 전부 false를 돌려주고 상태를 바꾸지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../lib/analytics.js', () => ({ trackEvent: vi.fn() }))
vi.mock('../../../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: vi.fn(async () => ({ written: [], skipped: [], failed: [] })) }))

import { ALL_BUTTONS, SECTION_ORDER, findResultTargetButton, isDisabledButton, validateButtons } from './index.js'
import runUi, { runUiActions, whenRunning } from './runUi.js'
import cuts, { cutActions } from './cuts.js'
import meta, { ACCOUNT_CARD_KEYS } from './meta.js'
import links, { RACER_COURSES } from './links.js'
import { ACCOUNT_CARD_STATES } from '../views/meta/AccountCardView.jsx'
import { RACER_SRCS } from '../views/meta/RacerView.jsx'
import { SLTERA_STAGE_IDS } from '../../../lib/slteraEvent.js'
import { VISIBLE_STAGE_IDS } from '../../../lib/stageConfig.js'
import { _resetFirebaseProgressForTests } from '../../../lib/firebaseProgress.js'
import { advanceRuntimeTime } from '../../../lib/gameRuntimeTime.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { useAuthStore } from '../../../store/useAuthStore.js'

// spec-final.json P4 항목(47) + 주인 없는 v2 항목(회색으로 P4가 둔다).
const P4_ITEMS = [
  'u-hud', 'u-lowhp', 'u-boss-warn', 'u-portal', 'u-pause', 'u-bag', 'u-student', 'u-death', 'u-result-now', 'u-escape',
  'u-continue', 'u-result-exit', 'u-result-weapon', 'u-result-outfit', 'u-next-unlock', 'u-fail-screen',
  'c-nikuo', 'c-nikuo-fail', 'c-racer-gym', 'c-racer-bike', 'c-s6-finale', 'c-part1', 'c-ride-cut', 'c-ride-leg', 'c-sltera',
  'c-exit-bike', 'c-bus-rampage', 'c-s5-bike', 'se-title-xmas', 'se-title-snow',
  'mt-coinshop', 'mt-missions', 'mt-legal', 'mt-ranking', 'mt-notes', 'mt-inspection', 'mt-account-card', 'mt-room-signin',
  'mt-consent', 'mt-music-room', 'v-knock', 'l-title', 'l-landing', 'l-comics', 'l-studio', 'l-admin', 'l-racer',
]
const UNOWNED_V2 = ['mt-mock', 'mt-lobby', 'mt-mission-toast', 'mt-settings', 'r-shelf', 'r-tryon', 'r-save-failed']
const P4_BUTTONS = [...runUi, ...cuts, ...meta, ...links]
const ids = new Set(ALL_BUTTONS.map((b) => b.id))
const has = (item) => [...ids].some((id) => id === item || id.startsWith(`${item}:`))
const byId = (id) => ALL_BUTTONS.find((b) => b.id === id)

describe('P4 coverage', () => {
  it('every P4 button is valid and lives in a known section', () => {
    expect(validateButtons(P4_BUTTONS)).toEqual([])
    const sections = new Set(SECTION_ORDER.map((s) => s.id))
    for (const b of P4_BUTTONS) expect(sections.has(b.section), b.id).toBe(true)
  })

  it('every P4 item and every unowned v2 item has a button', () => {
    expect(P4_ITEMS).toHaveLength(47)
    for (const item of [...P4_ITEMS, ...UNOWNED_V2]) expect(has(item), item).toBe(true)
  })

  it('a ranking board per visible stage, plus the overall board', () => {
    expect(byId('mt-ranking:all')).toMatchObject({ kind: 'view', resultTarget: 'ranking' })
    for (const stageId of VISIBLE_STAGE_IDS) expect(byId(`mt-ranking:${stageId}`)?.props).toEqual({ stageId })
  })

  it('six account-card states, keyed the same as the view', () => {
    expect(ACCOUNT_CARD_KEYS.map(([k]) => k).sort()).toEqual(Object.keys(ACCOUNT_CARD_STATES).sort())
    expect(ACCOUNT_CARD_KEYS).toHaveLength(6)
    for (const [state] of ACCOUNT_CARD_KEYS) expect(byId(`mt-account-card:${state}`)?.props).toEqual({ state })
  })

  it('both racer courses the game embeds: a view each and a standalone link each', () => {
    const embedded = Object.values(RACER_SRCS).map((src) => new URL(src, 'https://x.test').searchParams.get('course'))
    expect(RACER_COURSES.map(([c]) => c).sort()).toEqual([...embedded].sort())
    for (const course of embedded) {
      const href = byId(`l-racer:${course}`)?.href
      expect(href).toBe(`/minigame/sltera-run/?course=${course}`)
      expect(href).not.toMatch(/embed=1/)
    }
    expect(byId('c-racer-gym')?.props).toEqual({ which: 'gym' })
    expect(byId('c-racer-bike')?.props).toEqual({ which: 'bike' })
  })

  it('an instant Sltera run per Sltera stage, and the in-run repeat button', () => {
    for (const stageId of SLTERA_STAGE_IDS) expect(byId(`c-sltera:${stageId}`)?.run).toEqual({ stageId })
    expect(byId('c-sltera:now')).toMatchObject({ inRun: true, kind: 'action' })
  })

  it('waiting items are grey with a reason; the bus round and the S5 bike leg (trunk d5670efc) are live', () => {
    for (const [id, badge] of [['c-ride-leg', '준비중'], ['u-result-now', '준비중'],
      ['u-continue', '불가'], ['u-fail-screen', '불가'], ...UNOWNED_V2.map((id) => [id, '준비중'])]) {
      const b = byId(id)
      expect(b?.badge, id).toBe(badge)
      expect(isDisabledButton(b), id).toBe(true)
      expect(b.reason, id).toMatch(/[가-힣]/)
    }
    expect(isDisabledButton(byId('c-bus-rampage'))).toBe(false)
    expect(byId('c-s5-bike')).toMatchObject({ kind: 'run', badge: '미공개', run: { stageId: 'stage5' } })
    expect(isDisabledButton(byId('c-s5-bike'))).toBe(false)
  })

  it('result-screen buttons open the read-only views', () => {
    expect(findResultTargetButton('coinShop')?.id).toBe('mt-coinshop')
    expect(findResultTargetButton('missionCenter')?.id).toBe('mt-missions')
    expect(findResultTargetButton('ranking')?.id).toBe('mt-ranking:all')
  })

  it('links leave by full reload to real pages and never back into /test', () => {
    for (const b of P4_BUTTONS.filter((x) => x.kind === 'link')) {
      expect(b.href, b.id).toMatch(/^(\/|https:\/\/media\.escapezombie\.com\/)/)
      expect(new URL(b.href, 'https://escapezombie.com').pathname, b.id).not.toMatch(/^\/test\/?$/)
    }
    expect(byId('l-landing:inquiry').ko).toMatch(/실제 글이 올라감/)
    expect(byId('l-studio').ko).toMatch(/보기만/)
  })
})

describe('P4 actions outside a sandbox run (T7)', () => {
  let originalState
  beforeEach(() => {
    originalState = useGameStore.getState()
    _resetFirebaseProgressForTests()
    useAuthStore.setState({ user: null, status: 'signedOut' })
    expect(useGameStore.getState().resetGame('stage1')).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: false, phase: 'playing' })
  })
  afterEach(() => {
    vi.useRealTimers()
    useGameStore.setState(originalState, true)
  })

  const pick = (s) => ({
    phase: s.phase, pauseSource: s.pauseSource, hp: s.player.hp, godMode: s.godMode, escapePortalActive: s.escapePortalActive,
    studentDialogue: s.studentDialogue, newlyUnlockedWeaponIds: s.newlyUnlockedWeaponIds,
    newlyUnlockedOutfitIds: s.newlyUnlockedOutfitIds, gameKey: s.gameKey, qaSandboxRun: s.qaSandboxRun,
  })

  it('every run-ui, cut and in-run action returns false and changes nothing', async () => {
    const before = pick(useGameStore.getState())
    for (const [name, fn] of Object.entries({ ...runUiActions, ...cutActions })) expect(await fn(), name).toBe(false)
    const ctx = { actions: {}, toast: vi.fn(), info: vi.fn(), quitToList: vi.fn(), openView: vi.fn() }
    for (const b of P4_BUTTONS.filter((x) => x.inRun)) expect(await b.action(ctx), b.id).toBe(false)
    expect(pick(useGameStore.getState())).toEqual(before)
  })

  it('list buttons schedule nothing on a normal run', () => {
    vi.useFakeTimers()
    const fn = vi.fn()
    expect(whenRunning(fn)).toBe(false)
    for (const b of P4_BUTTONS.filter((x) => typeof x.then === 'function')) b.then({})
    advanceRuntimeTime(5000)
    vi.advanceTimersByTime(60000)
    expect(fn).not.toHaveBeenCalled()
    expect(useGameStore.getState().phase).toBe('playing')
  })
})
