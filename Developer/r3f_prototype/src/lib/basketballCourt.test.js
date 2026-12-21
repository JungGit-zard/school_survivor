import { describe, expect, it } from 'vitest'
import { COURT_LINE_WIDTH, FIBA, basketballCourtZones, fitBasketballCourt } from './basketballCourt.js'
import { GYM_COURT_COLORS } from './indoorFloorArt.js'
import { getStageBounds } from './stageConfig.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'

// FIBA 표를 테스트가 따로 들고 있다: 모듈의 표를 고치면 여기서 걸린다(미터).
const RULES = { halfWidth: 7.5, halfLength: 14, centreRadius: 1.8, keyHalfWidth: 2.45, freeThrowZ: 8.2, freeThrowRadius: 1.8, basketZ: 12.425, boardZ: 12.8, threeRadius: 6.75, threeX: 6.6, noChargeRadius: 1.25 }
const wrongParts = (court) => Object.entries(RULES).filter(([key, metres]) => Math.abs(court[key] - metres * court.unit) > 1e-9).map(([key]) => key)

describe('FIBA 농구 코트 비율', () => {
  it.each(['stage1', 'stage3', 'stage5'])('%s 경계에 맞춰도 모든 치수가 배율 하나를 쓴다', (stageId) => {
    const { halfX, halfZ } = getStageBounds(stageId)
    const court = fitBasketballCourt({ halfX, halfZ })
    expect(wrongParts(court)).toEqual([])
    expect(court.halfWidth + court.apron).toBeLessThanOrEqual(halfX + 1e-9)
    expect(court.halfLength + court.apron).toBeLessThanOrEqual(halfZ + 1e-9)
    // 3점 직선과 원호가 한 점에서 만난다
    expect(Math.hypot(court.threeX, court.basketZ - court.threeJoinZ)).toBeCloseTo(court.threeRadius, 9)
  })
  it('가로만 늘린 코트는 걸린다(음성 대조)', () => {
    const court = fitBasketballCourt(getStageBounds('stage3'))
    expect(wrongParts({ ...court, halfWidth: court.halfWidth * 1.1, keyHalfWidth: court.keyHalfWidth * 1.1 })).toEqual(['halfWidth', 'keyHalfWidth'])
  })
  it('선은 규격보다 굵고(폰에서 보임) 키를 덮을 만큼 굵지 않다', () => {
    const { unit } = fitBasketballCourt(getStageBounds('stage3'))
    expect(COURT_LINE_WIDTH).toBeGreaterThan(FIBA.lineWidth * unit)
    expect(COURT_LINE_WIDTH).toBeLessThanOrEqual(0.12)
  })
})

describe('Stage 3 바닥 = 농구 코트 한 면', () => {
  const court = fitBasketballCourt(getStageBounds('stage3'))
  const zones = basketballCourtZones(court, GYM_COURT_COLORS)
  it('색은 페인트 하나와 흰 선 하나뿐이다(다른 종목 선 없음)', () => {
    expect([...new Set(zones.map((z) => z.tint))].sort()).toEqual([GYM_COURT_COLORS.paint, GYM_COURT_COLORS.line].sort())
    expect(zones.filter((z) => z.arc)).toHaveLength(1 + 3 * 2) // 센터서클 + 양쪽 자유투·3점·노차지
  })
  it('페인트는 무채색이라 붉은 공격 예고와 섞이지 않는다(버건디는 걸린다)', () => {
    const chroma = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...c) - Math.min(...c) }
    expect(chroma(GYM_COURT_COLORS.paint)).toBeLessThan(16)
    expect(chroma('#6B1F2B')).toBeGreaterThan(60)
  })
  it('남북이 거울처럼 같다', () => {
    const rects = zones.filter((z) => z.rect && !z.frame).map((z) => z.rect)
    const key = (r) => r.map((v) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(5)).join(',')
    const all = new Set(rects.map(key))
    for (const [x0, z0, x1, z1] of rects) expect(all.has(key([x0, -z1, x1, -z0]))).toBe(true)
  })
  it('골대는 바닥에 그린 바스켓 자리에 코트 배율로 선다', () => {
    const hoops = getStageObjectPlacements('stage3').filter(({ type }) => type === 'basketballHoop')
    expect(hoops.map(({ position }) => position[2]).sort((a, b) => a - b)).toEqual([-court.basketZ, court.basketZ].map((z) => Number(z.toFixed(3))))
    for (const hoop of hoops) {
      expect(hoop.position[0]).toBe(0)
      expect(hoop.scale).toBeCloseTo(court.unit, 3)
    }
  })
})
