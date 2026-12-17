// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  B05_CHANT_TELEGRAPH,
  B10_STAMP_DECAL,
  b05ChantTelegraphEnvelope,
  createExpansionTelegraphVisual,
  disposeExpansionTelegraphVisual,
  EXPANSION_PATTERN_SHAPES,
  EXPANSION_TELEGRAPH_FILL,
  updateExpansionTelegraphVisual,
} from './expansionTelegraphs.js'
import { syncExpansionTelegraphs } from './ExpansionHazardLayer.jsx'
import { clearExpansionAttacks, createExpansionAttackState, expansionAttackContains, stepExpansionAttack } from '../../lib/expansionAttackRuntime.js'
import { TELEGRAPH_FEATHER } from '../../lib/telegraphStyle.js'

afterEach(() => vi.restoreAllMocks())

describe('B10 telegraph shapes (spec Part B §6-1 · §12-3)', () => {
  // 2026-12-05 보스 특수기: 결재 도장(disk) → 결재 라인(도장 4개 'disks', 전용 그림 bossSpecialTelegraphs.js).
  it('maps the approval line to disks and the approval-board swing to a sector', () => {
    expect(EXPANSION_PATTERN_SHAPES.b10_p1).toBe('disks')
    expect(EXPANSION_PATTERN_SHAPES.b10_p2).toBe('sector')
  })

  it('builds the b10_p2 120° sector from its snapshot without a stamp decal', () => {
    const root = createExpansionTelegraphVisual({ patternId: 'b10_p2', shape: 'sector', phase: 'windup', originXZ: [1, 2], directionXZ: [0, 1], rangeUnits: 3.2, angleDeg: 120, windupMs: 1000, elapsedMs: 0 })
    expect(root).not.toBeNull()
    expect(root.name).toBe('expansion-sector-windup')
    expect(root.getObjectByName('b10-stamp-decal')).toBeUndefined()
    disposeExpansionTelegraphVisual(root)
  })

  it('keeps the b10_p1 windup a plain disc (stamp hidden) and stamps 決 only on the hit: windup 0, active 0.9', () => {
    const fillText = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
      clearRect() {}, beginPath() {}, arc() {}, stroke() {}, fillText, set strokeStyle(_) {}, set fillStyle(_) {},
      set lineWidth(_) {}, set font(_) {}, set textAlign(_) {}, set textBaseline(_) {},
    }))
    const event = { patternId: 'b10_p1', shape: 'disk', phase: 'windup', originXZ: [0, -5], radius: 1.6, windupMs: 1300, elapsedMs: 0 }
    const root = createExpansionTelegraphVisual(event)
    const decal = root.getObjectByName('b10-stamp-decal')
    expect(decal).toBeDefined()
    expect(fillText).toHaveBeenCalledWith('決', expect.any(Number), expect.any(Number))
    expect(decal.geometry.parameters.width).toBeCloseTo(1.6 * B10_STAMP_DECAL.radiusScale * 2, 6)
    updateExpansionTelegraphVisual(root, { ...event, elapsedMs: 0 })
    expect(root.userData.stampMat.opacity).toBe(0)
    // 2026-11-14 Terry: 경고(windup)는 원형 색상만 — 도장 무늬는 windup 내내 보이지 않는다.
    expect(B10_STAMP_DECAL.windupMaxOpacity).toBe(0)
    updateExpansionTelegraphVisual(root, { ...event, elapsedMs: 650 })
    expect(root.userData.stampMat.opacity).toBe(0)
    updateExpansionTelegraphVisual(root, { ...event, elapsedMs: 1300 })
    expect(root.userData.stampMat.opacity).toBe(0)
    const dispose = vi.spyOn(root.userData.stampMat, 'dispose')
    disposeExpansionTelegraphVisual(root)
    expect(dispose).toHaveBeenCalled()

    const active = createExpansionTelegraphVisual({ ...event, phase: 'active', elapsedMs: 0 })
    updateExpansionTelegraphVisual(active, { ...event, phase: 'active' })
    expect(active.userData.stampMat.opacity).toBe(B10_STAMP_DECAL.activeOpacity)
    disposeExpansionTelegraphVisual(active)
  })

  it('never adds the stamp decal to other bosses’ disks', () => {
    const root = createExpansionTelegraphVisual({ patternId: 'b06_p1', shape: 'disk', phase: 'windup', originXZ: [0, 0], radius: 1.4, windupMs: 1000, elapsedMs: 0 })
    expect(root.getObjectByName('b10-stamp-decal')).toBeUndefined()
    expect(root.userData.stampMat).toBeUndefined()
    disposeExpansionTelegraphVisual(root)
  })
})

// Stage 6 B05 교장 「교가 제창」(b05_p2) 십자: 등장·퇴장만 부드럽게(Terry 2026-11-22). 타격 순간 표시 = 실제 피격 범위 그대로.
describe('B05 chant cross telegraph eases in and out (visual only)', () => {
  const W = 1400, A = 350

  it('envelope: 0 at windup start, 1 held well before impact, 1 through the hit window, smooth to 0 after', () => {
    const at = (phase, e) => ({ ...b05ChantTelegraphEnvelope(phase, e, W, A) })
    expect(at('windup', 0)).toMatchObject({ fade: 0, scale: B05_CHANT_TELEGRAPH.startScale })
    // 등장 램프는 단조 증가, fadeInMs에서 1에 닿고 타격 직전까지 1로 고정.
    let prev = at('windup', 0)
    for (let e = 10; e <= B05_CHANT_TELEGRAPH.fadeInMs; e += 10) {
      const cur = at('windup', e)
      expect(cur.fade).toBeGreaterThanOrEqual(prev.fade)
      expect(cur.scale).toBeGreaterThanOrEqual(prev.scale)
      prev = cur
    }
    for (const e of [B05_CHANT_TELEGRAPH.fadeInMs, 700, 1200, W - 1]) expect(at('windup', e)).toMatchObject({ fade: 1, scale: 1, flash: 0 })
    expect(B05_CHANT_TELEGRAPH.fadeInMs).toBeLessThan(W * 0.5)
    // 피해 판정 창(active): 배율·불투명도 배수 정확히 1, 타격 첫 순간 번쩍(1) → active 끝 0.
    for (const e of [W, W + 100, W + A - 1]) expect(at('active', e)).toMatchObject({ fade: 1, scale: 1 })
    expect(at('active', W).flash).toBe(1)
    expect(at('active', W + A).flash).toBe(0)
    // 퇴장: recovery 시작 1에서 fadeOutMs에 0까지 단조 감소(smoothstep — 시작·끝 기울기 0).
    expect(at('recovery', W + A).fade).toBe(1)
    let last = 1
    for (let e = W + A; e <= W + A + B05_CHANT_TELEGRAPH.fadeOutMs; e += 15) {
      const f = at('recovery', e).fade
      expect(f).toBeLessThanOrEqual(last)
      last = f
    }
    expect(at('recovery', W + A + B05_CHANT_TELEGRAPH.fadeOutMs).fade).toBe(0)
    expect(at('recovery', W + A + 5).fade).toBeGreaterThan(0.99)
    // 경과 시간이 없는 이벤트는 숨기지 않는다(곡선 없이 그대로).
    expect(at('windup', undefined)).toMatchObject({ fade: 1, scale: 1, flash: 0 })
  })

  // 2026-12-05 교가 제창 3절: b05_p2는 이제 십자 3번(cross_seq)이라 전용 그림(bossSpecialTelegraphs.js)이 그린다.
  // 한 root 유지·recovery 페이드·타격 순간 그림 = 피격 범위 대조는 BossSpecialTelegraphs.test.js가 절마다 본다.
  // 아래 envelope 곡선(b05ChantTelegraphEnvelope)은 순수 함수로 남아 있어 위 테스트가 계속 본다.

  it('other bosses keep the old behaviour (no envelope, gone in recovery)', () => {
    const event = { patternId: 'b08_p1', shape: 'cross', phase: 'windup', originXZ: [0, 0], rangeUnits: 5, widthUnits: 0.7, windupMs: 1400, activeMs: 350, elapsedMs: 0 }
    const group = new THREE.Group(), cache = new Map()
    syncExpansionTelegraphs(group, cache, [event])
    const root = group.children[0]
    expect(root.userData.b05Chant).toBeUndefined()
    expect(root.scale.x).toBe(1)
    expect(root.userData.fillMat.opacity).toBe(EXPANSION_TELEGRAPH_FILL.windupOpacity)
    event.phase = 'recovery'; event.elapsedMs = 1800
    syncExpansionTelegraphs(group, cache, [event])
    expect(group.children).toHaveLength(0)
  })

})

describe('lane arrows (2026-12-18)', () => {
  // The arrows advance along uTelegraphLane.xy, so it must point from the attacker down the lane the fill grows along.
  const growAlongLane = (root) => {
    let sum = 0
    let reach = 0
    root.traverse((o) => {
      const lane = o.material?.userData?.telegraphLane?.value
      const grow = o.geometry?.getAttribute?.('telegraphGrow')
      if (!lane || !grow) return
      reach = lane.z
      for (let i = 0; i < grow.count; i += 1) sum += grow.getX(i) * lane.x + grow.getY(i) * lane.y
    })
    return { sum, reach }
  }
  const base = { patternId: 'x', phase: 'windup', originXZ: [1, 2], rangeUnits: 6, widthUnits: 1, damage: 5, windupMs: 900, elapsedMs: 0 }

  it.each([[0, 1], [1, 0], [0, -1], [-0.6, 0.8]])('points down the lane for direction %d,%d', (dx, dz) => {
    const far = [1 + dx * 6, 2 + dz * 6]
    const side = [dz * 0.5, -dx * 0.5]
    const polygon = [[1 - side[0], 2 - side[1]], [1 + side[0], 2 + side[1]], [far[0] + side[0], far[1] + side[1]], [far[0] - side[0], far[1] - side[1]]]
    const line = { ...base, shape: 'line', directionXZ: [dx, dz], yaw: Math.atan2(dx, dz) } // the runtime always sends yaw; the hit geometry reads it too
    for (const event of [line, { ...line, safetyPolygons: [polygon] }]) {
      const root = createExpansionTelegraphVisual(event)
      const { sum, reach } = growAlongLane(root)
      expect(reach).toBeGreaterThan(5.9)
      expect(sum).toBeGreaterThan(1.5)
      disposeExpansionTelegraphVisual(root)
    }
  })

  it('draws no arrows on discs', () => {
    const root = createExpansionTelegraphVisual({ ...base, shape: 'disk', radius: 1.5 })
    expect(growAlongLane(root).reach).toBe(0)
    disposeExpansionTelegraphVisual(root)
  })
})
