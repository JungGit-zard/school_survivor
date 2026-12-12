// @vitest-environment jsdom
// T7 (P3 무기 · 레벨업 · 성장): 카탈로그의 모든 무기·카드·패시브·영구 강화 계획·보스 패시브에 버튼이 있고,
// 목록 버튼은 전부 샌드박스 판을 열어 그 상태를 만들며, 판 안 버튼은 샌드박스가 아니면 false다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../lib/testSession.js', () => ({
  isTestSession: () => true,
  isTestSessionPathname: (p) => p === '/test' || p === '/test/',
  isQaAppBuild: () => false,
  _setTestSessionForTests: () => {},
}))
vi.mock('../../../lib/analytics.js', () => ({ trackEvent: vi.fn() }))

import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, _setFirebaseProgressClientForTests } from '../../../lib/firebaseProgress.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { qaTestActions } from '../../../lib/qaTestActions.js'
import { setQaSandboxRunActive } from '../../../lib/qaSandbox.js'
import { UPGRADES } from '../../HUD.jsx'
import { UPGRADE_EFFECTS } from '../../../lib/upgrades.js'
import { getAllWeaponIds } from '../../../lib/weaponCatalog.js'
import { PASSIVE_CATALOG } from '../../../lib/passiveCatalog.js'
import { WEAPON_PERMANENT_UPGRADE_PLANS } from '../../../lib/weaponPermanentUpgrades.js'
import { BOSS_PASSIVE_ITEMS } from '../../../lib/bossPassiveItems.js'
import { isDisabledButton, validateButtons } from './index.js'
import weapons from './weapons.js'

function recordingClient(calls) {
  return new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : (...args) => { calls.push(String(name)); void args; return Promise.resolve(null) }) })
}

const ids = new Set(weapons.map((b) => b.id))
const has = (id) => ids.has(id)
const ctx = () => ({ actions: qaTestActions, toast: vi.fn(), info: vi.fn(), quitToList: vi.fn(), openView: vi.fn() })
// 판 화면 청크를 늦게 읽는 두 버튼(스타링크 추락·급식)은 따로 본다.
const LAZY = /starlink|drop:lunch/

let originalState
let progressCalls
beforeEach(() => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('PROD', true)
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  progressCalls = []
  _setFirebaseProgressClientForTests(recordingClient(progressCalls))
})
afterEach(() => {
  expect(progressCalls).toEqual([])
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
  _seedHydratedFirebaseProgressForTests()
})

describe('weapons section coverage', () => {
  it('buttons are valid and live in the weapons section', () => {
    expect(validateButtons(weapons)).toEqual([])
    for (const b of weapons) expect(b.section).toBe('weapons')
  })

  it('every spec item of the section has a button', () => {
    for (const item of ['w-grant', 'w-all', 'w-max', 'w-card', 'w-card-screen', 'w-levelup', 'w-level', 'w-replace', 'w-combo', 'w-starlink',
      'w-pack', 'w-drop', 'w-chest', 'w-inucon', 'w-hanako', 'w-passive', 'w-perm', 'w-bosspassive', 'w-encyclopedia']) {
      expect([...ids].some((id) => id === item || id.startsWith(`${item}:`)), item).toBe(true)
    }
  })

  it('every weapon, card, passive, permanent plan and boss passive has its buttons', () => {
    for (const id of getAllWeaponIds()) {
      expect(has(`w-max:${id}`), id).toBe(true)
      expect(has(`w-encyclopedia:${id}`), id).toBe(true)
      for (let lv = 1; lv <= 5; lv += 1) expect(has(`w-grant:${id}:${lv}`), `${id} Lv${lv}`).toBe(true)
    }
    for (const u of UPGRADES) {
      expect(has(`w-card:${u.key}`), u.key).toBe(true)
      const kind = UPGRADE_EFFECTS[u.key]?.kind
      if (kind === 'acquire' || kind === 'player') expect(has(`w-card-screen:${u.key}`), u.key).toBe(true)
    }
    for (const id of Object.keys(PASSIVE_CATALOG)) expect(has(`w-passive:${id}`), id).toBe(true)
    for (const id of Object.keys(WEAPON_PERMANENT_UPGRADE_PLANS)) expect(has(`w-perm:${id}`), id).toBe(true)
    for (const id of Object.keys(BOSS_PASSIVE_ITEMS)) expect(has(`w-bosspassive:${id}`), id).toBe(true)
  })

  it('every live list run button opens a sandbox run and its follow-up does not throw', () => {
    for (const b of weapons.filter((x) => x.kind === 'run' && !isDisabledButton(x) && !LAZY.test(x.id))) {
      expect(qaTestActions.startTestRun(b.run.stageId, b.run), b.id).toBe(true)
      expect(() => b.then?.(qaTestActions), b.id).not.toThrow()
      expect(useGameStore.getState().qaSandboxRun, b.id).toBe(true)
    }
  })

  it('every in-run button works inside a sandbox run (not false)', () => {
    for (const b of weapons.filter((x) => x.inRun && !LAZY.test(x.id))) {
      qaTestActions.startTestRun('stage1')
      expect(b.action(ctx()), b.id).not.toBe(false)
    }
  })

  it('outside a sandbox run every in-run button returns false and leaves the run state alone (ranking-cheat guard)', () => {
    useGameStore.setState({ qaSandboxRun: false })
    setQaSandboxRunActive(false) // the bridge reads this module flag, which the store's run actions keep in step
    const before = useGameStore.getState()
    for (const b of weapons.filter((x) => x.inRun)) expect(b.action(ctx()), b.id).toBe(false)
    const after = useGameStore.getState()
    for (const key of ['player', 'weapons', 'phase', 'pendingLevelUps', 'inucon', 'bossPassiveUnlocks']) expect(after[key], key).toBe(before[key])
  })

  it('the level-up screen buttons for account-locked weapons are grey with a reason', () => {
    const locked = weapons.filter((b) => b.id.startsWith('w-card-screen:') && b.badge === '불가')
    expect(locked.length).toBeGreaterThan(0)
    for (const b of locked) expect(b.reason).toMatch(/계정 해금/)
  })
})
