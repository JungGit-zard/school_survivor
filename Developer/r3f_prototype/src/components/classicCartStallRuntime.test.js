// 스6 붕어빵 리어카(기획 §12) 런타임: 스7 규칙 공유(몸 접촉 1/초, HP 30, 0에서 격노) + 205초 덮개 뒤 피해 0.
// 자리(x 7.6)가 로사리 이동 한계선에서 0.3u 떨어져 있어 로사리 몸은 닿지 않는다 — 좀비만 깎는다.
// 실제 런타임(breakableStallRuntime.js)·실제 풀(refs.enemyPool)·로사리 자리(refs.playerPos)로 1초마다 닿음 검사를 돌린다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enemyPool, playerPos } from '../lib/refs.js'
import { CLASSIC_CART_STALLS } from '../lib/classicCartStalls.js'
import { getPlayerMovementBounds } from '../lib/playerMovementBounds.js'
import { BUNGEOPPANG_STALL_RULES, VENDOR_PHASE, isStallShutterTime, shutterStallSet } from '../lib/bungeoppangStall.js'
import { breakStallEntry, createBreakableStallRuntime, scanBreakableStallContacts } from './breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import { useGameStore } from '../store/useGameStore.js'

const FAR = [0, 40]
const R = 0.28 // 좀비 충돌 반경 — 면에 밀착한 몸 중심(닿음 여유 0.36 안)

function defsFor(stageId) {
  const c = CLASSIC_CART_STALLS[stageId]
  return [{ id: c.id, rect: { x: c.xUnits, z: c.zUnits, halfX: c.halfXUnits, halfZ: c.halfZUnits }, home: { x: c.vendorUnits[0], z: c.vendorUnits[1], yaw: 0 }, seat: { x: c.seatUnits[0], z: c.seatUnits[1] } }]
}
function spawnBody(x, z) {
  const handle = { index: -1, generation: 0 }
  enemyPool.spawnInto(handle, { type: 'E113', x, y: 0.37, z, hp: 28, maxHp: 28, visualScale: 4 / 3 })
  return handle.index
}
// 카운터 면(−x)에 몸 가장자리가 닿게.
function counterFaceBody(stageId, dz = 0) {
  const c = CLASSIC_CART_STALLS[stageId]
  return spawnBody(c.xUnits - (c.halfXUnits + R), c.zUnits + dz)
}
function rub(rt, fromSec, seconds) {
  for (let k = 1; k <= seconds; k += 1) scanBreakableStallContacts(rt, (fromSec + k) * 1000)
}

let brokenBefore
beforeEach(() => {
  enemyPool.reset()
  playerPos.set(FAR[0], 0, FAR[1])
  brokenBefore = useGameStore.getState().brokenStallIds
})
afterEach(() => {
  enemyPool.reset()
  playerPos.set(FAR[0], 0, FAR[1])
  for (const c of Object.values(CLASSIC_CART_STALLS)) restoreBreakableStageObstacle(c.id)
  useGameStore.setState({ brokenStallIds: brokenBefore })
})

describe.each(['stage6'])('%s 리어카 런타임', (stageId) => {
  it('스7 규칙: 좀비 몸 1/초. 로사리는 이동 한계선에 붙어 서도 닿지 않는다(0)', () => {
    const rt = createBreakableStallRuntime(stageId, defsFor(stageId))
    expect(rt.set.rules.stall).toBe(BUNGEOPPANG_STALL_RULES)
    expect(rt.crowdOnly).toBe(false)
    const stall = rt.set.entries[0].stall
    counterFaceBody(stageId)
    rub(rt, 0, 5)
    expect(stall.hp).toBe(30 - 5)
    // 로사리 혼자: 카운터 쪽 이동 한계(x 6.5)에 붙어 서도 앞면(6.8)까지 0.3u > 닿음 여유 0.272u → 0.
    enemyPool.reset()
    const m = getPlayerMovementBounds(stageId)
    const c = CLASSIC_CART_STALLS[stageId]
    playerPos.set(m.maxX, 0, c.zUnits)
    rub(rt, 5, 10)
    expect(stall.hp).toBe(30 - 5)
  })

  it('0이 되면 부서지고 아저씨가 격노한다', () => {
    const rt = createBreakableStallRuntime(stageId, defsFor(stageId))
    const entry = rt.set.entries[0]
    counterFaceBody(stageId, -0.6)
    counterFaceBody(stageId, 0.6)
    let broke = false
    for (let k = 1; k <= 20 && !broke; k += 1) {
      scanBreakableStallContacts(rt, k * 1000)
      if (entry.contact === 'broken') { broke = true; breakStallEntry(rt, entry, k * 1000) }
    }
    expect(broke).toBe(true)
    expect(entry.stall.broken).toBe(true)
    expect(entry.stall.hp).toBe(0)
    expect(entry.vendor.phase).toBe(VENDOR_PHASE.ENRAGED)
    expect(useGameStore.getState().brokenStallIds).toContain(entry.id)
  })

  it('205초 덮개 뒤로는 피해 0(새 격노 없음)', () => {
    const rt = createBreakableStallRuntime(stageId, defsFor(stageId))
    const entry = rt.set.entries[0]
    expect(isStallShutterTime(rt.set, 204_999)).toBe(false)
    expect(isStallShutterTime(rt.set, 205_000)).toBe(true)
    counterFaceBody(stageId)
    rub(rt, 200, 3)
    expect(entry.stall.hp).toBe(27)
    expect(shutterStallSet(rt.set)).toBe(1)
    expect(entry.stall.shuttered).toBe(true)
    const m = getPlayerMovementBounds(stageId)
    playerPos.set(m.maxX, 0, CLASSIC_CART_STALLS[stageId].zUnits)
    rub(rt, 205, 60)
    expect(entry.stall.hp).toBe(27)
    expect(entry.stall.broken).toBe(false)
    expect(entry.vendor.phase).toBe(VENDOR_PHASE.IDLE)
  })
})
