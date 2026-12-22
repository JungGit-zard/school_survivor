// 출구 고리 ↔ 부서지는 노점·리어카(2026-12-06 balanceqa 결함 2). 규칙 lib/portalPlacement.js:
// 출구 중심은 breakable 콜라이더 상자(원점 아님)에서 고리 반지름 1.5u + 로사리 반폭 0.136u = 1.636u(0.409블록) 이상 떨어진다.
// 스3 실측(고치기 전): 고리가 리어카와 겹친 판 3.1%, 가장 가까운 중심이 콜라이더에서 0.56u(빨려 들어가기 0.6u 안).
// 스6·스7은 이미 떨어져 있어 결과가 한 개도 바뀌지 않는다(아래 합계는 고치기 전 코드로 잰 값).
import { describe, expect, it } from 'vitest'
import {
  PORTAL_BREAKABLE_CLEARANCE_UNITS, PORTAL_RING_RADIUS_UNITS, distanceToPortalBox, getPortalBreakableBoxes, pickPortalPosition,
} from './portalPlacement.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { CLASSIC_CART_STALLS } from './classicCartStalls.js'

const lcg = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 } }

function sweep(stageId, n, fn) {
  const m = getPlayerMovementBounds(stageId)
  const pr = lcg(777)
  for (let k = 0; k < n; k += 1) {
    const player = { x: m.minX + pr() * (m.maxX - m.minX), z: m.minZ + pr() * (m.maxZ - m.minZ) }
    fn(player, pickPortalPosition(stageId, player, lcg(1000 + k)), k)
  }
}

describe('출구 고리는 부서지는 노점·리어카 콜라이더에서 고리 반지름 + 로사리 반폭 밖', () => {
  it('clearance = 1.5 + 0.136u, 상자는 원점이 아니라 콜라이더 사각형', () => {
    expect(PORTAL_RING_RADIUS_UNITS).toBe(1.5)
    expect(PORTAL_BREAKABLE_CLEARANCE_UNITS).toBeCloseTo(1.636, 10)
    const c = CLASSIC_CART_STALLS.stage3
    expect(getPortalBreakableBoxes('stage3')).toEqual([{ minX: c.xUnits - c.halfXUnits, maxX: c.xUnits + c.halfXUnits, minZ: c.zUnits - c.halfZUnits, maxZ: c.zUnits + c.halfZUnits }])
    for (const stageId of ['stage1', 'stage2', 'stage4', 'stage5']) expect(getPortalBreakableBoxes(stageId), stageId).toEqual([])
  })

  it('스3 고정 씨앗 3,000번: 출구 중심이 리어카 콜라이더에서 1.636u 안에 열리지 않는다(빨려 들어가기 0.6u·고리 1.5u 겹침 0)', () => {
    const [box] = getPortalBreakableBoxes('stage3')
    let min = Infinity
    sweep('stage3', 3000, (player, [x, , z], k) => {
      if (x === player.x && z === player.z) return // 갇힌 로사리 자리 폴백(접근 경로 없음) — 예전과 같다
      const d = distanceToPortalBox(x, z, box)
      min = Math.min(min, d)
      expect(d, `${k}: (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeGreaterThanOrEqual(PORTAL_BREAKABLE_CLEARANCE_UNITS)
    })
    expect(min).toBeGreaterThanOrEqual(PORTAL_BREAKABLE_CLEARANCE_UNITS)
  })

  // 2026-12-22: 로사리가 프롭에 붙어 선 씨앗에서 출구가 발밑에 열리던 버그를 고쳐, 이제 1,000번 모두 고정 정문이다.
  it('스6·스7은 어디 서 있든 고정 출구에 열린다(고정 씨앗 1,000번 좌표 합계)', () => {
    const GOLDEN = { stage6: 1000 * 10500, stage7: 1000 * 12500 }
    for (const stageId of ['stage6', 'stage7']) {
      let sum = 0
      sweep(stageId, 1000, (_, [x, , z]) => { sum += Math.round(x * 1000) + Math.round(z * 1000) })
      expect(sum, stageId).toBe(GOLDEN[stageId])
    }
  })
})
