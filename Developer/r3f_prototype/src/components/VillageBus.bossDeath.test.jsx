// @vitest-environment jsdom
// Stage 7 보스 B11이 부른 학원 승합차는 보스가 죽으면 예고도 차도 함께 사라진다(2026-12-25).
// 다른 보스 기술은 cancelExpansionAttack으로 바로 사라지는데, 승합차만 버스 상태기계가 넘겨받아 죽은 뒤에도 달려와 지금 HP 25%를 깎았다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ frame: null }))
vi.mock('@react-three/fiber', async (importOriginal) => ({ ...(await importOriginal()), useFrame: (callback) => { h.frame = callback } }))
vi.mock('./VillageBusModel.jsx', () => ({ default: () => null }))

import VillageBus from './VillageBus.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { cancelExpansionAttack, clearExpansionAttacks, createExpansionAttackState, stepExpansionAttack } from '../lib/expansionAttackRuntime.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { VILLAGE_BUS_PHASE, villageBusLive } from '../lib/villageBus.js'
import { playerPos } from '../lib/refs.js'

const FRAME_MS = 1000 / 60
// 프레임 훅만 돌린다(그림은 만들지 않는다).
function Harness() { VillageBus({ stageId: 'stage7', gameKey: 7 }); return null }

let root, originalState
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => new Proxy({}, { get: () => () => {}, set: () => true }))
  originalState = useGameStore.getState()
  useGameStore.setState((s) => ({
    phase: 'playing', currentStageId: 'stage7', gameKey: 7, bossSpawned: true, bossAliveCount: 1, bossDefeated: false,
    player: { ...s.player, hp: 100, maxHp: 100 },
  }))
  resetRuntimeTime()
  root = createRoot(document.createElement('div'))
  act(() => root.render(<Harness />))
})
afterEach(() => {
  act(() => root.unmount())
  clearExpansionAttacks()
  useGameStore.setState(originalState, true)
  resetRuntimeTime()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// 보스(0, −4)가 로사리(0, 0)에게 승합차를 부른다. dieAtMs에 보스가 죽는다. untilMs의 로사리 HP와 버스 단계를 돌려준다.
function play({ dieAtMs = Infinity, untilMs = 8000 } = {}) {
  playerPos.set(0, 0, 0)
  const boss = createExpansionAttackState('B11', 'b11', 7)
  boss.patternIndex = 1 // b11_van
  const args = { deltaMs: FRAME_MS, playing: true, alive: true, gameKey: 7, x: 0, z: -4, playerX: 0, playerZ: 0, hpRatio: 0.9, playerHp: 100, obstacles: [] }
  const seen = []
  let dead = false
  for (let ms = FRAME_MS; ms <= untilMs; ms += FRAME_MS) {
    setRuntimeElapsedMs(ms)
    if (!dead && ms >= dieAtMs) {
      dead = true
      // Enemy.jsx 보스 사망 순서 그대로: 공격 취소 → 처치 기록.
      cancelExpansionAttack(boss)
      expect(useGameStore.getState().recordBossDefeat('B11')).toBe(true)
      expect(useGameStore.getState().bossDefeated).toBe(true)
    }
    if (!dead) stepExpansionAttack(boss, args)
    h.frame({}, 1 / 60)
    if (dead) seen.push(villageBusLive.phase)
    else if (villageBusLive.kind === 'boss') seen.push(`boss-${villageBusLive.phase}`)
  }
  return { hp: useGameStore.getState().player.hp, seen }
}

describe('B11 학원 승합차 — 보스가 죽은 뒤', () => {
  it('대조: 보스가 살아 있으면 예고 뒤 달려와 지금 HP 25%를 깎는다', () => {
    const { hp, seen } = play()
    expect(seen).toContain('boss-warning')
    expect(seen).toContain('boss-driving')
    expect(hp).toBeCloseTo(75, 6)
  })
  it.each([['예고 중', 3000], ['달리는 중', 4500]])('%s에 보스가 죽으면 승합차가 바로 사라지고 맞지 않는다', (_, dieAtMs) => {
    const { hp, seen } = play({ dieAtMs })
    expect(hp).toBe(100)
    expect(new Set(seen.slice(-Math.floor((8000 - dieAtMs) / FRAME_MS) + 1))).toEqual(new Set([VILLAGE_BUS_PHASE.IDLE]))
  })
})
