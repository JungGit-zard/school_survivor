// 화난 노점 주인 추격이 소품에 막혀 서지 않는다(2026-12-06 balanceqa 결함 1 — 스3 160판 중 3판이 3~10초 섰다).
// 실제 런타임(breakableStallRuntime.js: 스테이지 장애물 + 몸 반경 0.28u 충돌 + 맵 경계)으로 노점을 부수고 주인을 한 고정 스텝(1/60초)씩 돌린다.
// 로사리는 서 있다: (a) 부서진 노점 건너편, (b) 소품 바로 뒤(곧은 추격이 소품 면에 정면으로 막히는 자리 — 스3 둘은 실측 재현 자리를
// 2026-12-22 코트 개편에서 옮겨진 소품과 같은 만큼 옮긴 것: 공 수레 z −11.8 → −13.4, 흩어진 공 z −12.1 → −13.0).
// 받아들임: 추격 중 1초 넘게 0.3u 안에 머문 적이 없고(측정기 '막힘'과 같은 잣대), 난타 사거리(1.5u)에 들어가 예고를 하고,
// 분노가 끝나면 앉는 자리로 돌아가 앉는다. 추격 속도(로사리 × 1.6)·예고 0.2초·영역은 그대로다.
import { afterEach, describe, expect, it } from 'vitest'
import { CLASSIC_CART_STALLS } from '../lib/classicCartStalls.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { BUNGEOPPANG_VENDOR_RAGE, VENDOR_PHASE, stepStallSetVendors } from '../lib/bungeoppangStall.js'
import { breakStallEntry, createBreakableStallRuntime } from './breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import { BUNGEOPPANG_SEAT_LOCAL, BUNGEOPPANG_STALL_YAW, BUNGEOPPANG_VENDOR_LOCAL, localToWorld } from './expansion/bungeoppangStallModel.js'
import { useGameStore } from '../store/useGameStore.js'

const DT = 1 / 60
const STILL_UNITS = 0.3
const MAX_BLOCKED_SEC = 1

function cartDefs(stageId) {
  const c = CLASSIC_CART_STALLS[stageId]
  return [{ id: c.id, rect: { x: c.xUnits, z: c.zUnits, halfX: c.halfXUnits, halfZ: c.halfZUnits }, home: { x: c.vendorUnits[0], z: c.vendorUnits[1], yaw: 0 }, seat: { x: c.seatUnits[0], z: c.seatUnits[1] } }]
}
// 스7 노점: VillageBungeoppangStall.jsx와 같은 계산(createBungeoppangStallScene의 origin·home·seat).
function stage7Defs() {
  const b = EXPANSION_STAGES.stage7.layout.breakables[0]
  const rect = { x: b.xUnits, z: b.zUnits, halfX: b.halfXUnits, halfZ: b.halfZUnits }
  const origin = { x: rect.x - rect.halfX + 0.65, z: rect.z - 0.1 }
  const home = localToWorld(origin, BUNGEOPPANG_STALL_YAW, BUNGEOPPANG_VENDOR_LOCAL[0], BUNGEOPPANG_VENDOR_LOCAL[1], { x: 0, z: 0 })
  const seat = localToWorld(origin, BUNGEOPPANG_STALL_YAW, BUNGEOPPANG_SEAT_LOCAL[0], BUNGEOPPANG_SEAT_LOCAL[1], { x: 0, z: 0 })
  return [{ id: b.id, rect, home: { x: home.x, z: home.z, yaw: BUNGEOPPANG_STALL_YAW }, seat }]
}

const usedIds = new Set()
afterEach(() => {
  for (const id of usedIds) restoreBreakableStageObstacle(id)
  usedIds.clear()
  useGameStore.setState({ brokenStallIds: [], brokenStallAtMs: {} })
})

function runRage(stageId, defs, player) {
  usedIds.add(defs[0].id)
  const rt = createBreakableStallRuntime(stageId, defs)
  const entry = rt.set.entries[0]
  breakStallEntry(rt, entry, 0) // 장애물 은퇴 + 격노(게임과 같은 길)
  const v = entry.vendor
  const ctx = { nowMs: 0, dtSec: DT, playerX: player[0], playerZ: player[1], playerSpeed: 3, playerHp: 100, bounds: rt.bounds, collides: rt.collides }
  let anchor = null; let maxBlocked = 0; let telegraphSec = null; let seatedSec = null; let steered = false
  for (let i = 1; i <= 60 * 45 && seatedSec === null; i += 1) {
    ctx.nowMs = i * DT * 1000
    stepStallSetVendors(rt.set, ctx)
    const sec = i * DT
    if (v.steerSide !== 0) steered = true
    if (v.phase === VENDOR_PHASE.CHASE) {
      if (!anchor || Math.hypot(v.x - anchor.x, v.z - anchor.z) > STILL_UNITS) anchor = { x: v.x, z: v.z, s: sec }
      maxBlocked = Math.max(maxBlocked, sec - anchor.s)
    } else anchor = null
    if (telegraphSec === null && v.phase === VENDOR_PHASE.TELEGRAPH) telegraphSec = sec
    if (v.phase === VENDOR_PHASE.SEATED) seatedSec = sec
    expect(rt.collides(v.x, v.z) && v.phase !== VENDOR_PHASE.RETURN && v.phase !== VENDOR_PHASE.SEATED, `${stageId} 장애물 안 (${v.x}, ${v.z})`).toBe(false)
  }
  return { v, seat: defs[0].seat, maxBlocked, telegraphSec, seatedSec, steered }
}

const CASES = [
  // [스테이지, 이름, defs, 로사리 자리, 소품에 정면으로 막히는 자리인가]
  ['stage3', '부서진 리어카 건너편(북쪽)', () => cartDefs('stage3'), [-3.8, -9.6], false],
  ['stage3', '공 수레 뒤(실측 재현: 씨앗 3, 10.2초)', () => cartDefs('stage3'), [-5.5, -14.2], true],
  ['stage3', '흩어진 공 뒤(실측 재현: 씨앗 5, 8.5초)', () => cartDefs('stage3'), [3.9, -13.6], true],
  ['stage6', '부서진 리어카 건너편(북쪽)', () => cartDefs('stage6'), [4.0, 3.6], false],
  ['stage6', '남쪽 골대 건너편(정면)', () => cartDefs('stage6'), [-3.0, 7.7], true],
  ['stage7', '부서진 노점 앞(서쪽 골목)', stage7Defs, [6.8, 0.7], false],
  ['stage7', '버스 정류장 벤치 뒤(정면)', stage7Defs, [7.0, 9.8], true],
]

describe('화난 주인은 소품에 1초 넘게 막히지 않고 난타 사거리에 닿은 뒤 제자리로 돌아간다', () => {
  it.each(CASES)('%s %s', (stageId, _name, defsOf, player, blockedHeadOn) => {
    const r = runRage(stageId, defsOf(), player)
    expect(r.maxBlocked, 'blocked sec').toBeLessThanOrEqual(MAX_BLOCKED_SEC)
    expect(r.telegraphSec, 'reached barrage range').not.toBeNull()
    expect(r.telegraphSec).toBeLessThan(BUNGEOPPANG_VENDOR_RAGE.rageMaxSec)
    if (blockedHeadOn) expect(r.steered, 'went around the prop').toBe(true)
    expect(r.seatedSec, 'seated').not.toBeNull()
    expect([r.v.x, r.v.z]).toEqual([r.seat.x, r.seat.z])
  })
})
