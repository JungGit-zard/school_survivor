// Stage 8 반짝 세일 떨이 손님 — 단계 C 문 열림 예고(기획 Planner/stage8_market_street_plan_20261205.md §6-1 "화면 밖" 줄).
// 못박는 것: 화면 안 문에서 나오는 몸만 0.85초 늦게 · 화면 밖 문은 예전과 같음(엇갈림만) · 예고 자리 = 늦춘 몸 자리 ·
// 화면 안 몸이 없거나 사각형이 없으면 손대지 않음 · 다른 대형은 손대지 않음.
import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import {
  SALE_CROWD_DOOR_MARKER_RADIUS, SALE_CROWD_DOOR_WARNING_MS, SALE_CROWD_FORMATION, buildSaleCrowdSpawns,
  isSaleCrowdDoorOnScreen, scheduleSaleCrowdDoorWarning, shouldStaggerExpansionBurst, takeDueStaggered,
} from './expansionSpawns.js'
import { getStageBounds } from './stageConfig.js'

const EVT = { sec: 25, type: 'E113', count: 6, formation: SALE_CROWD_FORMATION, saleTarget: 'redPocha' }
const PLAYER = { x: 0, z: -5 }

function crowd() {
  const obstacles = (EXPANSION_STAGES.stage8.layout.obstacles ?? []).map((o) => ({ ...o }))
  return buildSaleCrowdSpawns('stage8', EVT, PLAYER, getStageBounds('stage8'), 6, obstacles, { nowSec: 25 })
    .map((c) => ({ type: c.type, pos: c.pos, shopDoor: true, saleCrowd: c.saleCrowd }))
}

describe('세일 손님 문 열림 예고(데이터)', () => {
  it('0.85초 · 표식 r 0.45u', () => {
    expect(SALE_CROWD_DOOR_WARNING_MS).toBe(850)
    expect(SALE_CROWD_DOOR_MARKER_RADIUS).toBe(0.45)
    expect(isSaleCrowdDoorOnScreen(0, 0, { minX: -1, maxX: 1, minZ: -1, maxZ: 1 })).toBe(true)
    expect(isSaleCrowdDoorOnScreen(2, 0, { minX: -1, maxX: 1, minZ: -1, maxZ: 1 })).toBe(false)
    expect(isSaleCrowdDoorOnScreen(0, 0, null)).toBe(false)
  })
})

describe('세일 손님 문 열림 예고(행동)', () => {
  it('화면 안 문(빨간포차 남쪽 문 z −10.45)의 세 몸만 0.85초 늦고, 화면 밖 문(z −15.45)은 엇갈림만', () => {
    const batch = crowd()
    expect(batch).toHaveLength(6)
    const screen = { minX: -9.36, maxX: 9.36, minZ: -13, maxZ: -1 }
    const list = []
    const warned = scheduleSaleCrowdDoorWarning(list, 'stage8', EVT, batch, 25, 'tok', screen)
    expect(list).toHaveLength(6)
    const inside = batch.map((e) => isSaleCrowdDoorOnScreen(e.pos[0], e.pos[2], screen))
    expect(inside.filter(Boolean)).toHaveLength(3)
    expect(warned).toEqual(batch.filter((_, i) => inside[i]).map((e) => [e.pos[0], e.pos[2]]))
    // 25초 줄은 90초 전이라 스8 엇갈림(2초)도 걸린다 — 같은 식으로 더한다.
    expect(shouldStaggerExpansionBurst('stage8', EVT, 6)).toBe(true)
    const spread = EXPANSION_STAGES.stage8.earlyRowStagger.spreadSec
    list.forEach((item, i) => {
      expect(item.entry).toBe(batch[i])
      expect(item.token).toBe('tok')
      expect(item.atSec).toBeCloseTo(25 + (inside[i] ? 0.85 : 0) + (spread * i) / 6, 9)
    })
    // 0.85초 전에는 화면 안 몸이 하나도 나오지 않는다.
    const early = takeDueStaggered(list, 25 + 0.84)
    early.forEach((item) => expect(isSaleCrowdDoorOnScreen(item.entry.pos[0], item.entry.pos[2], screen)).toBe(false))
  })

  it('문이 모두 화면 밖이거나 사각형이 없으면 손대지 않는다(null) — 예전 길 그대로', () => {
    const batch = crowd()
    const list = []
    expect(scheduleSaleCrowdDoorWarning(list, 'stage8', EVT, batch, 25, 'tok', { minX: -9, maxX: 9, minZ: 0, maxZ: 10 })).toBeNull()
    expect(scheduleSaleCrowdDoorWarning(list, 'stage8', EVT, batch, 25, 'tok', null)).toBeNull()
    expect(list).toHaveLength(0)
  })

  it('세일 대형이 아니면 손대지 않는다', () => {
    const batch = crowd()
    const list = []
    expect(scheduleSaleCrowdDoorWarning(list, 'stage8', { ...EVT, formation: 'shop_doors' }, batch, 25, 'tok', { minX: -20, maxX: 20, minZ: -20, maxZ: 20 })).toBeNull()
    expect(list).toHaveLength(0)
  })
})
