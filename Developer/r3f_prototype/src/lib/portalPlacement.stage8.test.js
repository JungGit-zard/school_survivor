// Stage 8 탈출구는 늘 남문 앵커 (0, 14.5)(2026-12-06, balanceqa 측정: 210초 생존 94판 중 34판이 무작위 먼 자리).
// 원인: 고정 앵커의 접근 경로 검사(L자 두 갈래 + 옆 통로 우회)가 노점 콜라이더에 막혀, 서 있을 수 있는 자리의 17%에서
// 무작위 자리로 넘어갔다(셔터 벽은 이 검사에 들어가지 않는다 — getPortalBlockers는 스테이지 프롭 콜라이더만 본다).
import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getPortalBlockers, pickPortalPosition } from './portalPlacement.js'

const standable = (stageId, step = 0.5) => {
  const mb = getPlayerMovementBounds(stageId)
  const blockers = getPortalBlockers(stageId)
  const out = []
  for (let z = mb.minZ + 0.25; z <= mb.maxZ - 0.25; z += step) {
    for (let x = mb.minX + 0.25; x <= mb.maxX - 0.25; x += step) {
      if (!blockers.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ)) out.push({ x, z })
    }
  }
  return out
}

describe('Stage 8 탈출구 — 늘 남문 앵커', () => {
  it('데이터: stage8 layout.portalAnchorAlways, 다른 스테이지에는 없다', () => {
    expect(EXPANSION_STAGES.stage8.layout.portalAnchorAlways).toBe(true)
    for (const [id, s] of Object.entries(EXPANSION_STAGES)) if (id !== 'stage8') expect(s.layout?.portalAnchorAlways, id).toBeUndefined()
  })

  it('서 있을 수 있는 모든 자리(0.5u 격자)에서 (0, 14.5) — 예전에 무작위로 넘어가던 북문 앞 중앙통로 (0, −13.75) 포함', () => {
    const points = standable('stage8')
    expect(points.length).toBeGreaterThan(1000)
    for (const p of [...points, { x: 0, z: -13.75 }, { x: -0.6, z: -13.75 }]) {
      const pos = pickPortalPosition('stage8', p, () => 0.5)
      expect([pos[0], pos[2]], `${p.x},${p.z}`).toEqual([0, 14.5])
    }
  })

  it('스6 정문은 예전 규칙 그대로(경로 검사) — 격자 전부 앵커', () => {
    for (const p of standable('stage6', 1)) expect(pickPortalPosition('stage6', p, () => 0.5)[2]).toBe(10.5)
  })
})
