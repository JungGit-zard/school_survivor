// 노점 런타임 소리 배선(2026-12-05 soundmini): 닿음 '똑', 33% 외침 한 번, 부서짐(차 충돌음 아님), 주인 격노·돌진·예고·
// 첫 접촉(playerHit 아님)·난타 틱·한숨. 실제 런타임(breakableStallRuntime.js) + 실제 스토어로 한 판을 돌린다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useGameStore } from '../store/useGameStore.js'
import { _resetAuthStoreForTests } from '../store/useAuthStore.js'
import { _resetForTests as resetWeaponUnlocksForTests } from '../lib/weaponUnlocks.js'
import { subscribeSfx } from '../lib/sfxEvents.js'
import { playerPos } from '../lib/refs.js'
import { breakStallEntry, createBreakableStallRuntime, scanBreakableStallContacts, stepBreakableStallVendors } from './breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'

const STALL_ID = 'qa_sfx_stall'
let events
let unsubscribe
beforeEach(() => {
  _resetAuthStoreForTests()
  resetWeaponUnlocksForTests()
  useGameStore.getState().resetGame()
  useGameStore.setState((s) => ({ phase: 'playing', player: { ...s.player, hp: 90, maxHp: 90 } }))
  events = []
  unsubscribe = subscribeSfx((e) => events.push(e.id))
})
afterEach(() => {
  unsubscribe()
  restoreBreakableStageObstacle(STALL_ID)
})

describe('breakable stall runtime sfx wiring', () => {
  it('bumps, shouts once at 33%, smashes, then plays the whole vendor rage cycle', () => {
    const rt = createBreakableStallRuntime('stage7', [{ id: STALL_ID, rect: { x: 0, z: 0, halfX: 1, halfZ: 0.5 }, home: { x: 0, z: 1.2, yaw: 0 }, seat: { x: 1.2, z: 1.2 } }])
    const entry = rt.set.entries[0]
    playerPos.x = 0; playerPos.z = 0.6
    let nowMs = 0
    // 로사리가 1초마다 비빈다(몸마다 1초 쿨다운) → HP 30이 30번에 부서진다.
    while (!entry.stall.broken) {
      nowMs += 1000
      scanBreakableStallContacts(rt, nowMs)
      if (entry.contact === 'broken') breakStallEntry(rt, entry, nowMs)
    }
    expect(events.filter((id) => id === 'stallBump')).toHaveLength(29)
    expect(events.filter((id) => id === 'vendorShoutMale')).toHaveLength(1)
    // 외침은 HP가 처음 33%(30 × 0.33 = 9.9 → 9) 이하가 된 닿음에서 — 21번째 닿음 바로 뒤.
    expect(events.indexOf('vendorShoutMale')).toBe(21)
    expect(events.at(-1)).toBe('stallSmash')
    expect(events).not.toContain('slteraCrash')

    events.length = 0
    const dt = 1 / 60
    for (let k = 0; k < 60 * 14; k += 1) {
      nowMs += dt * 1000
      stepBreakableStallVendors(rt, nowMs, dt, useGameStore.getState())
      if (entry.vendor.phase === 'seated') break
    }
    expect(events).toContain('vendorRageMale')
    expect(events).toContain('vendorRush')
    expect(events.filter((id) => id === 'vendorTelegraph')).toHaveLength(2)
    expect(events.filter((id) => id === 'vendorBarrageConnect')).toHaveLength(2)
    expect(events.filter((id) => id === 'vendorBarrageTick')).toHaveLength(18)
    expect(events.at(-1)).toBe('vendorSighMale')
    expect(events).not.toContain('playerHit')
    expect(useGameStore.getState().player.hp).toBeCloseTo(40, 1)
  })
})
