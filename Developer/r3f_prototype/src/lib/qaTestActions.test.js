// @vitest-environment jsdom
// T7 (테스트 페이지 P0 — 랭킹 치트 차단): 샌드박스 판이 아니면 테스트 동작·다리 요청은 전부 false를 돌려주고
// 상태를 하나도 바꾸지 않는다. 프로덕션 빌드의 일반 판에서는 무적·무기 치트도 켜지지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./analytics.js', () => ({ trackEvent: vi.fn() }))
vi.mock('./firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: vi.fn(async () => ({ written: [], skipped: [], failed: [] })) }))

import { _resetFirebaseProgressForTests } from './firebaseProgress.js'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { qaTestActions } from './qaTestActions.js'
import {
  getQaAppearance, isQaArenaEmpty, requestQaSkip, requestQaSpawn, requestQaTeleport, setQaAppearance,
  setQaArenaEmpty, setQaStartSec, takeQaSkipSec, takeQaStartSec, takeQaTeleport,
} from './qaTestBridge.js'

const MASTER = { uid: 'master', email: 'zard5388@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }

let originalState
beforeEach(() => {
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  expect(useGameStore.getState().resetGame('stage1')).toBe(true)
  expect(useGameStore.getState().qaSandboxRun).toBe(false)
})
afterEach(() => {
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
})

const pick = (s) => ({
  phase: s.phase, hp: s.player.hp, goldTotal: s.goldTotal, goldSession: s.goldSession, runButtons: s.runButtons,
  godMode: s.godMode, escapePortalActive: s.escapePortalActive, matildaSpawned: s.matildaSpawned, gameKey: s.gameKey,
  currentStageId: s.currentStageId, qaSandboxRun: s.qaSandboxRun,
})

describe('qa test actions outside a sandbox run', () => {
  it('every in-run action returns false and changes nothing', () => {
    const before = pick(useGameStore.getState())
    const a = qaTestActions
    expect(a.setGod(true)).toBe(false)
    expect(a.setHpRatio(0)).toBe(false)
    expect(a.addGold(100)).toBe(false)
    expect(a.showRunButtons()).toBe(false)
    expect(a.skipForward(30)).toBe(false)
    expect(a.restartRun()).toBe(false)
    expect(a.quitToList()).toBe(false)
    expect(a.openPortal()).toBe(false)
    expect(a.clearNow()).toBe(false)
    expect(a.dieNow()).toBe(false)
    expect(a.spawnMatildaNow()).toBe(false)
    expect(a.matildaKiss()).toBe(false)
    expect(a.pause()).toBe(false)
    expect(a.reapplyGodAfterReset()).toBe(false)
    expect(a.isGodOn()).toBe(false)
    expect(pick(useGameStore.getState())).toEqual(before)
  })

  it('bridge requests are refused and reads stay empty', () => {
    expect(setQaStartSec(120)).toBe(false)
    expect(takeQaStartSec()).toBe(0)
    expect(requestQaSkip(60)).toBe(false)
    expect(takeQaSkipSec()).toBe(0)
    expect(requestQaSpawn({ kind: 'enemy', type: 'E01' })).toBe(false)
    expect(setQaArenaEmpty(true)).toBe(false)
    expect(isQaArenaEmpty()).toBe(false)
    expect(requestQaTeleport({ x: 1, z: 2 })).toBe(false)
    expect(takeQaTeleport()).toBeNull()
    expect(setQaAppearance('rosari')).toBe(false)
    expect(getQaAppearance()).toBeNull()
  })

  it('a public stage cannot be started as a sandbox outside the test session or DEV build', () => {
    vi.stubEnv('DEV', false)
    vi.stubEnv('PROD', true)
    expect(qaTestActions.startTestRun('stage1')).toBe(false)
    expect(qaTestActions.startBusRampageRun()).toBe(false)
    expect(useGameStore.getState().qaSandboxRun).toBe(false)
  })

  it('production build, ranked run: god mode and the weapon cheat stay off even for the master', () => {
    vi.stubEnv('DEV', false)
    vi.stubEnv('PROD', true)
    useAuthStore.setState({ user: MASTER, status: 'signedIn' })
    expect(useGameStore.getState().setGodMode(true)).toBe(false)
    expect(useGameStore.getState().godMode).toBe(false)
    const weaponsBefore = useGameStore.getState().weapons
    expect(useGameStore.getState().cheatAcquireWeapon('inucon')).toBe(false)
    expect(useGameStore.getState().weapons).toBe(weaponsBefore)
  })
})

describe('qa test actions inside a DEV sandbox run', () => {
  it('start, god without sign-in, hp, gold, buttons, restart keeps god, quit restores gold', () => {
    const goldBefore = useGameStore.getState().goldTotal
    expect(qaTestActions.startTestRun('stage9', { startSec: 100 })).toBe(true)
    let s = useGameStore.getState()
    expect(s).toMatchObject({ qaSandboxRun: true, currentStageId: 'stage9', godMode: true, rankingRun: null })
    expect(s.elapsedMs).toBe(100_000)
    expect(takeQaStartSec()).toBe(100)
    // 무적은 로그인 없이도 샌드박스 판에서 유지된다(QA 앱).
    useGameStore.getState().damagePlayer(9999, { ignoreInvulnerability: true })
    expect(useGameStore.getState().phase).toBe('playing')
    expect(qaTestActions.setHpRatio(0)).toBe(true)
    expect(useGameStore.getState().player.hp).toBe(1)
    expect(qaTestActions.addGold(100)).toBe(true)
    expect(useGameStore.getState().goldTotal).toBeGreaterThan(goldBefore)
    expect(qaTestActions.showRunButtons()).toBe(true)
    expect(useGameStore.getState().runButtons).toBeGreaterThan(0)
    expect(qaTestActions.restartRun()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: true, godMode: true })
    expect(qaTestActions.setGod(false)).toBe(true)
    expect(qaTestActions.restartRun()).toBe(true)
    expect(useGameStore.getState().godMode).toBe(false)
    expect(qaTestActions.addGold(50)).toBe(true)
    expect(qaTestActions.quitToList()).toBe(true)
    expect(useGameStore.getState().goldTotal).toBe(goldBefore)
    expect(qaTestActions.startTestRun('stage9', { god: false })).toBe(true)
    expect(useGameStore.getState().godMode).toBe(false)
  })
})
