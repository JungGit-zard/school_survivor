// @vitest-environment jsdom
// 단추 옷(Terry 2026-11-29): 과학실 가운 능력치 적용, 곰돌이 잠옷 마틸다 즉사 1회 막기, 단추 줍기 → runButtons.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../lib/firebaseRanking.js', () => ({ prepareRankingSubmission: r => r, submitRun: async () => ({ status: 'skipped' }), describeSubmission: () => ({}), retryPendingRankings: async () => ({ written: [], skipped: [], failed: [] }) }))
import {
  _resetFirebaseProgressForTests,
  _setFirebaseProgressClientForTests,
  applyCloudProgressSnapshot,
  buildCloudProgressSnapshot,
  updateFirebasePlayerProgress,
} from '../lib/firebaseProgress.js'
import { _resetGuestSessionSettingsForTests, saveTitleSettings } from '../lib/titleSettings.js'
import { _resetGuestOutfitUnlocksForTests, isOutfitUnlocked, setOutfitUnlocked } from '../lib/outfitUnlocks.js'
import { setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { PAJAMA_GUARD_MS, subscribePajamaGuard } from '../lib/pajamaGuard.js'
import { MAX_RUN_BUTTONS } from '../lib/outfitButtonPrices.js'
import { getFieldButtonCount, resetButtonDrops, rollButtonDrop } from '../lib/buttonDrop.js'
import { collectButtonPickup } from '../components/ButtonPickups.jsx'
import { createMatildaContactKillCountdown, advanceMatildaContactKillCountdown, resetMatildaContactKillCountdown } from '../components/Enemy.jsx'
import { useAuthStore } from './useAuthStore.js'
import { useGameStore } from './useGameStore.js'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 12, 0, 0))
})
afterEach(() => vi.useRealTimers())

let sequence = 0

function signIn(outfitUnlocks = {}) {
  const user = { uid: `button-outfit-${++sequence}` }
  _resetFirebaseProgressForTests()
  applyCloudProgressSnapshot({ progress: { records: {}, outfitUnlocks, titleSettings: {} } }, user)
  let remote = buildCloudProgressSnapshot()
  _setFirebaseProgressClientForTests({
    load: async () => structuredClone(remote),
    transaction: async (_path, mutate) => {
      const next = mutate(structuredClone(remote))
      if (next === undefined) return { committed: false }
      remote = structuredClone(next)
      return { committed: true, snapshot: { val: () => structuredClone(remote) } }
    },
  })
  useAuthStore.setState({ user, status: 'signedIn' })
}

// 단추 옷은 구매 트랜잭션만 보유를 쓴다 → 테스트는 진행도에 직접 심는다.
function own(outfitId) {
  updateFirebasePlayerProgress((progress) => {
    progress.outfitUnlocks = { ...(progress.outfitUnlocks ?? {}), [outfitId]: 1 }
    return progress
  })
}

function startRun(outfitId = 'default') {
  if (outfitId !== 'default') own(outfitId)
  saveTitleSettings({ playerOutfit: outfitId })
  setRuntimeElapsedMs(0)
  expect(useGameStore.getState().resetGame('stage1')).not.toBe(false)
  return useGameStore.getState()
}

beforeEach(() => {
  _resetGuestSessionSettingsForTests()
  _resetGuestOutfitUnlocksForTests()
  resetButtonDrops()
  signIn()
})

describe('button outfits are owned only through a purchase', () => {
  it('setOutfitUnlocked refuses labcoat/pajama; a stored purchase owns them', () => {
    expect(setOutfitUnlocked('labcoat')).toBe(false)
    expect(setOutfitUnlocked('pajama')).toBe(false)
    expect(isOutfitUnlocked('labcoat')).toBe(false)
    own('labcoat')
    expect(isOutfitUnlocked('labcoat')).toBe(true)
  })

  it('an unowned saved pajama plays as default (no block)', () => {
    saveTitleSettings({ playerOutfit: 'pajama' })
    useGameStore.getState().resetGame('stage1')
    expect(useGameStore.getState().runOutfitId).toBe('default')
    expect(useGameStore.getState().matildaDeathBlocksLeft).toBe(0)
  })
})

describe('labcoat stats flow through the run (xpMult 1.05, maxHpDelta -5)', () => {
  it('starts with max HP 95 and gains XP ×1.05 (25×4 = 105)', () => {
    const s = startRun('labcoat')
    expect(s.runOutfitId).toBe('labcoat')
    expect(s.player.maxHp).toBe(95)
    expect(s.player.hp).toBe(95)
    useGameStore.setState((st) => ({ player: { ...st.player, xp: 0, xpToNext: 1e9, level: 1 }, growthMultiplier: 1 }))
    for (let i = 0; i < 25; i += 1) useGameStore.getState().gainXp(4)
    expect(useGameStore.getState().player.xp).toBe(105)
  })
})

describe('pajama blocks one Matilda death per run', () => {
  it('first Matilda touch is blocked, second (after the guard) kills normally', () => {
    const pops = vi.fn()
    const unsubscribe = subscribePajamaGuard(pops)
    startRun('pajama')
    expect(useGameStore.getState().matildaDeathBlocksLeft).toBe(1)
    setRuntimeElapsedMs(60_000)
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 40 } }))
    const token = useGameStore.getState().player.hitFlashToken

    expect(useGameStore.getState().killPlayer('matilda')).toBe(false)
    let s = useGameStore.getState()
    expect(s.phase).toBe('playing')
    expect(s.player.hp).toBe(40)
    expect(s.player.invulnerable).toBe(true)
    expect(s.player.hitFlashToken).toBe(token + 1)
    expect(s.matildaDeathBlocksLeft).toBe(0)
    expect(s.pajamaGuardUntilMs).toBe(60_000 + PAJAMA_GUARD_MS)
    expect(pops).toHaveBeenCalledTimes(1)

    // 1.5초 안: 마틸다·일반 피해 모두 무시.
    setRuntimeElapsedMs(60_000 + PAJAMA_GUARD_MS - 1)
    useGameStore.setState((st) => ({ player: { ...st.player, invulnerable: false } }))
    expect(useGameStore.getState().killPlayer('matilda')).toBe(false)
    expect(useGameStore.getState().damagePlayer(10)).toBe(false)
    expect(useGameStore.getState().phase).toBe('playing')

    // 무적이 끝난 뒤 두 번째 접촉은 정상 즉사.
    setRuntimeElapsedMs(60_000 + PAJAMA_GUARD_MS)
    expect(useGameStore.getState().killPlayer('matilda')).toBe(true)
    s = useGameStore.getState()
    expect(s.phase).toBe('gameover')
    expect(s.deathCause).toBe('matilda')
    expect(s.player.hp).toBe(0)
    expect(pops).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('HP-0 deaths are not blocked', () => {
    startRun('pajama')
    setRuntimeElapsedMs(10_000)
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 5, invulnerable: false } }))
    useGameStore.getState().damagePlayer(50)
    expect(useGameStore.getState().phase).toBe('gameover')
    expect(useGameStore.getState().matildaDeathBlocksLeft).toBe(1)
  })

  it('other outfits die on the first Matilda touch', () => {
    startRun('default')
    expect(useGameStore.getState().killPlayer('matilda')).toBe(true)
    expect(useGameStore.getState().phase).toBe('gameover')
  })

  it('a new run refills the block', () => {
    startRun('pajama')
    setRuntimeElapsedMs(5_000)
    useGameStore.getState().killPlayer('matilda')
    expect(useGameStore.getState().matildaDeathBlocksLeft).toBe(0)
    startRun('pajama')
    expect(useGameStore.getState().matildaDeathBlocksLeft).toBe(1)
  })

  it('a blocked kill re-arms the Matilda contact countdown (Enemy.jsx)', () => {
    const countdown = createMatildaContactKillCountdown(100)
    expect(advanceMatildaContactKillCountdown(countdown, true, 120)).toBe(true)
    expect(advanceMatildaContactKillCountdown(countdown, true, 120)).toBe(false)
    resetMatildaContactKillCountdown(countdown)
    expect(advanceMatildaContactKillCountdown(countdown, true, 50)).toBe(false)
    expect(advanceMatildaContactKillCountdown(countdown, true, 60)).toBe(true)
  })
})

describe('button pickup → runButtons', () => {
  it('each pickup adds one, capped at MAX_RUN_BUTTONS for the stage', () => {
    startRun('default')
    expect(useGameStore.getState().runButtons).toBe(0)
    expect(collectButtonPickup()).toBe(1)
    expect(useGameStore.getState().runButtons).toBe(1)
    for (let i = 0; i < 40; i += 1) collectButtonPickup()
    expect(useGameStore.getState().runButtons).toBe(MAX_RUN_BUTTONS)
    startRun('default')
    expect(useGameStore.getState().runButtons).toBe(0)
  })

  it('a dropped button frees its field slot when collected', () => {
    startRun('default')
    expect(rollButtonDrop([1, 0, 2], 0, () => 0)).toBe(true)
    expect(getFieldButtonCount()).toBe(1)
    collectButtonPickup()
    expect(getFieldButtonCount()).toBe(0)
    expect(useGameStore.getState().runButtons).toBe(1)
  })
})
