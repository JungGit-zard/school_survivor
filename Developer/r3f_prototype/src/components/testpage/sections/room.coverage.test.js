// @vitest-environment jsdom
// T7 (P3 로자리 방 · 옷 · 모델): 모든 옷(숨김 포함)과 모든 모델에 버튼이 있고, 옷 버튼은 그 옷으로 샌드박스 판을 연다.
// 모델 버튼의 「준비중」 표시는 Player.jsx가 QA 외형을 실제로 읽는지와 맞아야 한다(P2가 합쳐지면 플래그를 켠다).
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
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
import { getQaAppearance } from '../../../lib/qaTestBridge.js'
import { getOutfitStats, listOutfits } from '../../../lib/outfitCatalog.js'
import { PLAYER_APPEARANCE_VALUES } from '../../../lib/playerAppearance.js'
import { validateButtons } from './index.js'
import room, { QA_MODEL_OVERRIDE_READY, appearanceName, outfitName } from './room.js'

function recordingClient(calls) {
  return new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : (...args) => { calls.push(String(name)); void args; return Promise.resolve(null) }) })
}

const byId = new Map(room.map((b) => [b.id, b]))

let originalState
let progressCalls
let setItem
beforeEach(() => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('PROD', true)
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  progressCalls = []
  _setFirebaseProgressClientForTests(recordingClient(progressCalls))
  setItem = vi.spyOn(Storage.prototype, 'setItem')
})
afterEach(() => {
  expect(progressCalls).toEqual([])
  expect(setItem).not.toHaveBeenCalled()
  setItem.mockRestore()
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
  _seedHydratedFirebaseProgressForTests()
})

describe('room / outfits / models section coverage', () => {
  it('buttons are valid; room items and the seasonal aliases are present', () => {
    expect(validateButtons(room)).toEqual([])
    for (const id of ['r-room', 'r-panels', 'r-feature-table', 'se-santa-coat', 'se-window']) expect(byId.has(id), id).toBe(true)
    expect(byId.get('se-santa-coat').section).toBe('seasonal')
    expect(byId.get('r-room').resultTarget).toBe('rosariRoom')
  })

  it('every outfit (hidden ones too) has a Korean-named run button that wears it for that sandbox run', () => {
    const outfits = listOutfits({ includeHidden: true })
    expect(outfits.length).toBeGreaterThan(10)
    for (const { id } of outfits) {
      const b = byId.get(`r-outfit-run:${id}`)
      expect(b, id).toBeTruthy()
      expect(outfitName(id), id).toMatch(/[가-힣]/)
      expect(qaTestActions.startTestRun(b.run.stageId, b.run), id).toBe(true)
      expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: true, runOutfitId: id, matildaDeathBlocksLeft: getOutfitStats(id).matildaDeathBlocks })
    }
    expect(useGameStore.getState().runOutfitId).toBe(outfits.at(-1).id)
    qaTestActions.startTestRun('stage1')
    expect(useGameStore.getState().runOutfitId).toBe('default')
  })

  it('santa coat run wears santa', () => {
    const b = byId.get('se-santa-coat')
    expect(qaTestActions.startTestRun(b.run.stageId, b.run)).toBe(true)
    expect(useGameStore.getState().runOutfitId).toBe('santa')
  })

  it('every appearance has a model button; the bridge carries it for the run', () => {
    for (const id of PLAYER_APPEARANCE_VALUES) {
      const b = byId.get(`r-model-run:${id}`)
      expect(b, id).toBeTruthy()
      expect(appearanceName(id)).toMatch(/[가-힣]/)
      expect(qaTestActions.startTestRun(b.run.stageId, b.run)).toBe(true)
      expect(getQaAppearance()).toBe(id)
    }
  })

  it('the 준비중 flag on model buttons matches whether Player.jsx reads the QA appearance', () => {
    const player = fs.readFileSync('src/components/Player.jsx', 'utf8') // vitest runs from the app root; import.meta.url is not file: under jsdom
    expect(QA_MODEL_OVERRIDE_READY).toBe(player.includes('getQaAppearance'))
    for (const id of PLAYER_APPEARANCE_VALUES) expect(byId.get(`r-model-run:${id}`).badge === '준비중').toBe(!QA_MODEL_OVERRIDE_READY)
  })

  it('the outfit feature table view resolves to a component', async () => {
    const mod = await byId.get('r-feature-table').view()
    expect(typeof mod.default).toBe('function')
  })
})
