import { describe, it, expect } from 'vitest'
import { computeTextbookLanding, getLandingBlockers } from './textbookLanding.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageObjectSightObstacles, restoreBreakableStageObstacle, retireBreakableStageObstacle } from '../components/StageObjects/stageObjectColliders.js'

// 시드 고정 유사난수 (결정적 테스트)
function seededRandom(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

function isInsideAnyBlocker(x, z, blockers) {
  return blockers.some((b) => (x - b.x) ** 2 + (z - b.z) ** 2 < b.rSq)
}

describe('computeTextbookLanding', () => {
  const bounds = getPlayerMovementBounds('stage1')
  const blockers = getLandingBlockers('stage1')

  it('맵 중앙 사망 → 착지점은 항상 이동 경계 안 + 장애물 밖 (수집 가능 보장)', () => {
    const random = seededRandom(42)
    for (let i = 0; i < 200; i++) {
      const pos = [(random() - 0.5) * 12, 0.3, (random() - 0.5) * 40]
      const land = computeTextbookLanding(pos, 'stage1', random)
      expect(land.x).toBeGreaterThanOrEqual(bounds.minX)
      expect(land.x).toBeLessThanOrEqual(bounds.maxX)
      expect(land.z).toBeGreaterThanOrEqual(bounds.minZ)
      expect(land.z).toBeLessThanOrEqual(bounds.maxZ)
      expect(isInsideAnyBlocker(land.x, land.z, blockers)).toBe(false)
    }
  })

  it('벽 바로 앞 사망 → 착지점이 경계 밖으로 나가지 않는다', () => {
    const random = seededRandom(7)
    for (let i = 0; i < 50; i++) {
      const land = computeTextbookLanding([bounds.maxX + 1.2, 0.3, 0], 'stage1', random)
      expect(land.x).toBeLessThanOrEqual(bounds.maxX)
    }
  })

  it('책상 위치에서 사망해도 착지점은 책상 콜라이더 밖', () => {
    const desk = blockers[0]
    const random = seededRandom(99)
    for (let i = 0; i < 50; i++) {
      const land = computeTextbookLanding([desk.x, 0.3, desk.z], 'stage1', random)
      expect(isInsideAnyBlocker(land.x, land.z, blockers)).toBe(false)
    }
  })
})

// 2026-12-05: 서 있는 부서지는 노점(스7 붕어빵 노점 1·스8 주인 있는 노점 4)은 정적 콜라이더 목록 밖이라 원 판정이 못 본다.
// 그 사각형 안에 떨어질 책만 가장 가까운 빈 가장자리 바로 밖(0.3u)으로 민다. 기준(예전 결과) = 노점을 모두 은퇴시킨 같은 던지기.
describe('computeTextbookLanding — 서 있는 부서지는 노점', () => {
  const STALLS = {
    stage7: ['exp_s7_bungeoppang_stall'],
    stage8: ['exp_s8_stall_wa3', 'exp_s8_stall_ea1', 'exp_s8_stall_wb1', 'exp_s8_stall_eb1'],
  }
  // 2026-12-09 스8 배치 A2: 노점은 돈 상자다(rotationY / cosY·sinY) — 판정과 가장자리 거리는 노점 로컬에서 잰다.
  const local = (o, x, z) => {
    const c = o.cosY ?? Math.cos(o.rotationY ?? 0); const s = o.sinY ?? Math.sin(o.rotationY ?? 0)
    const dx = x - o.x; const dz = z - o.z
    return [dx * c - dz * s, dx * s + dz * c]
  }
  const inside = (o, x, z) => { const [lx, lz] = local(o, x, z); return Math.abs(lx) < o.halfX && Math.abs(lz) < o.halfZ }
  function landingPair(stageId, ids, pos, seed) {
    for (const id of ids) retireBreakableStageObstacle(id)
    let before
    try { before = computeTextbookLanding(pos, stageId, seededRandom(seed)) } finally { for (const id of ids) restoreBreakableStageObstacle(id) }
    return { before, after: computeTextbookLanding(pos, stageId, seededRandom(seed)) }
  }

  for (const [stageId, ids] of Object.entries(STALLS)) {
    it(`${stageId}: 노점 안에 떨어질 책만 바뀌고(노점 밖·이동 경계 안·가장자리 0.3u), 나머지 착지점은 예전과 같다`, () => {
      const bounds = getPlayerMovementBounds(stageId)
      const stalls = getStageObjectSightObstacles(stageId).filter((o) => ids.includes(o.id))
      expect(stalls).toHaveLength(ids.length)
      const random = seededRandom(7)
      let changed = 0
      // 노점 둘레(사망 위치 = 노점 사각형 + 1.6u 안)와 맵 전체를 섞어 400번.
      for (let i = 0; i < 400; i += 1) {
        const o = stalls[i % stalls.length]
        const pos = i % 2 === 0
          ? [o.x + (random() * 2 - 1) * (o.halfX + 1.6), 0.3, o.z + (random() * 2 - 1) * (o.halfZ + 1.6)]
          : [bounds.minX + random() * (bounds.maxX - bounds.minX), 0.3, bounds.minZ + random() * (bounds.maxZ - bounds.minZ)]
        const { before, after } = landingPair(stageId, ids, pos, 1000 + i)
        const hit = stalls.find((s) => inside(s, before.x, before.z))
        if (!hit) { expect(after, `#${i}`).toEqual(before); continue }
        changed += 1
        for (const s of stalls) expect(inside(s, after.x, after.z), `#${i} ${hit.id}`).toBe(false)
        expect(after.x).toBeGreaterThanOrEqual(bounds.minX); expect(after.x).toBeLessThanOrEqual(bounds.maxX)
        expect(after.z).toBeGreaterThanOrEqual(bounds.minZ); expect(after.z).toBeLessThanOrEqual(bounds.maxZ)
        const [glx, glz] = local(hit, after.x, after.z)
        const gap = Math.hypot(Math.max(0, Math.abs(glx) - hit.halfX), Math.max(0, Math.abs(glz) - hit.halfZ))
        expect(gap, `#${i}`).toBeCloseTo(0.3, 5)
      }
      expect(changed).toBeGreaterThan(0) // 노점 둘레 사망은 실제로 노점 안에 떨어지기도 한다
    })

    it(`${stageId}: 부서진(은퇴한) 노점 자리에는 밀지 않는다`, () => {
      const random = seededRandom(11)
      const o = getStageObjectSightObstacles(stageId).find((s) => s.id === ids[0])
      const cx = o.x; const cz = o.z
      retireBreakableStageObstacle(ids[0])
      try {
        for (let i = 0; i < 50; i += 1) {
          const pos = [cx + (random() * 2 - 1) * 1.5, 0.3, cz + (random() * 2 - 1) * 1.5]
          const { before, after } = landingPair(stageId, ids.slice(1), pos, 500 + i)
          expect(after).toEqual(before)
        }
      } finally { restoreBreakableStageObstacle(ids[0]) }
    })
  }
})
