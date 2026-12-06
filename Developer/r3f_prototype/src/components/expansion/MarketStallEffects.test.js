// @vitest-environment jsdom
// Stage 8 단계 B 노점 효과(marketStallEffects.js) — 노점 4개가 나눠 쓰는 인스턴스 메시, 외곽선 없음(셔터만 소품 껍질), 보드 예산.
import { describe, expect, it, vi } from 'vitest'
import { createMarketEnvironment } from './marketEnvironment.js'
import { MARKET_DRESSING_CHUNKS } from './marketDressing.js'
import { marketPropTriangles } from './marketProps.js'
import {
  MARKET_DEBRIS_PER_STALL, MARKET_FOOD_KINDS, MARKET_SHOT_COUNT, MARKET_VENDOR_FOOD, buildFoodShotGeometry, createMarketStallEffects,
  disposeMarketStallEffects, marketStallEffectsStats, marketStallEffectsWorstCase,
} from './marketStallEffects.js'
import { triCount } from './bungeoppangStallModel.js'
import { getMarketBreakableStallDefs } from '../MarketBreakableStalls.jsx'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }),
})

const defs = getMarketBreakableStallDefs('stage8')

describe('Stage 8 노점 효과 메시', () => {
  const fx = createMarketStallEffects(defs)

  it('노점 4개 → 음식 4종(붕어빵 노점은 붕어빵, 포차 어묵꼬치, 따순손 계란빵, 호떡집 호떡), 종류마다 인스턴스 메시 하나', () => {
    expect(defs.map((d) => d.look)).toEqual(['bungeo', 'pocha', 'egg', 'hotteok'])
    expect(defs.map((d) => MARKET_VENDOR_FOOD[d.look])).toEqual(['fish', 'skewer', 'eggBread', 'hotteok'])
    expect(Object.keys(fx.shots).sort()).toEqual([...MARKET_FOOD_KINDS].sort())
    for (const food of MARKET_FOOD_KINDS) {
      expect(fx.shots[food].isInstancedMesh).toBe(true)
      expect(fx.shots[food].instanceMatrix.count).toBe(MARKET_SHOT_COUNT)
      expect(triCount(buildFoodShotGeometry(food))).toBeLessThan(200)
    }
    expect(fx.debris.instanceMatrix.count).toBe(4 * MARKET_DEBRIS_PER_STALL)
    expect(fx.telegraph.instanceMatrix.count).toBe(4)
    expect(fx.shutters.body.instanceMatrix.count).toBe(4)
  })

  it('효과에도 셔터(노점 뼈대)에도 외곽선이 없다(2026-12-06), 처음엔 전부 숨어 있다', () => {
    const meshes = []; fx.root.traverse((o) => { if (o.isMesh) meshes.push(o) })
    expect(meshes).toHaveLength(8)
    const outlines = meshes.filter((m) => /outline/.test(m.name) || m.material?.name === 'schoolyard-prop-outline')
    expect(outlines.map((m) => m.name)).toEqual([])
    expect(fx.shutters.outline).toBeNull()
    for (const m of meshes) expect(m.visible, m.name).toBe(false)
    expect(marketStallEffectsStats(fx)).toEqual({ drawCalls: 0, triangles: 0 })
  })

  it('보드 예산: 노점 4개·주인 4명 모두 격노 + 효과 전부가 꽉 찬 최악에서도 드로콜 ≤ 70, 삼각형 ≤ 95,000', () => {
    const halfX = 9.36, halfZ = 18
    const root = createMarketEnvironment('stage8', { ...EXPANSION_STAGE_VISUALS.stage8 }, { halfX, halfZ }, { layout: EXPANSION_STAGES.stage8.layout })
    let draws = 0
    root.traverse((o) => { if (o.isMesh || o.isSprite) draws += 1 })
    const tris = marketPropTriangles(root)
    // 팩 장식(GLB가 붙은 뒤): 덩어리 수 × 2, 삼각형 14,000 상한(MarketDressing.test)
    const dressing = { draws: MARKET_DRESSING_CHUNKS.length * 2, tris: 14000 }
    const effects = marketStallEffectsWorstCase(fx)
    const total = { draws: draws + dressing.draws + effects.drawCalls, tris: tris + dressing.tris + effects.triangles }
    console.info('[stage8 phase B worst case]', { board: { draws, tris }, dressing, effects, total })
    expect(effects.drawCalls).toBe(8) // shutter outline removed 2026-12-06 (stall shell)
    expect(total.draws).toBeLessThanOrEqual(70)
    expect(total.tris).toBeLessThanOrEqual(95000)
  })

  it('정리', () => { expect(() => disposeMarketStallEffects(fx)).not.toThrow() })
})
