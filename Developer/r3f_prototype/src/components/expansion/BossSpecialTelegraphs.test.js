// @vitest-environment jsdom
// S5~S7 보스 특수기(2026-12-05) 바닥 그림 — 그림 = 실제 피격 조각(하위 타격별), 한 root로 windup → active → recovery, 고리 셰이더 = 판정 수식.
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { clearExpansionAttacks, createExpansionAttackState, expansionAttackSnapshots, stepExpansionAttack } from '../../lib/expansionAttackRuntime.js'
import { bossSpecialHitContains, waveRingGapCenter, waveRingOuterRadius } from '../../lib/bossSpecials.js'
import { expansionPolygonContains } from '../../lib/expansionAttackSafety.js'
import { TELEGRAPH_FEATHER, TELEGRAPH_PALETTE } from '../../lib/telegraphStyle.js'
import { createExpansionTelegraphVisual, disposeExpansionTelegraphVisual } from './expansionTelegraphs.js'
import { syncExpansionTelegraphs } from './ExpansionHazardLayer.jsx'

afterEach(clearExpansionAttacks)

function cast(type, index, extra = {}) {
  clearExpansionAttacks()
  const state = createExpansionAttackState(type, `vis:${type}:${index}`, 0)
  state.patternIndex = index
  const a = { x: 0, z: 0, playerX: 0.4, playerZ: 3, playing: true, alive: true, gameKey: 0, hpRatio: 1, deltaMs: 2500, playerHp: 100, obstacles: [], ...extra }
  stepExpansionAttack(state, a)
  expect(state.snapshot, `${type}:${index}`).toBeTruthy()
  return { state, a, s: state.snapshot }
}
// 그림 조각(번짐 제외)의 삼각형을 월드로.
function triangles(group) {
  group.updateWorldMatrix(true, true) // 부모(root 위치 = 스냅샷 원점)까지 반영
  const out = []
  group.traverse((mesh) => {
    if (!mesh.isMesh || mesh.name === TELEGRAPH_FEATHER.name || !mesh.geometry.attributes.color) return
    const p = mesh.geometry.attributes.position
    for (let i = 0; i < p.count; i += 3) {
      const vs = [0, 1, 2].map((j) => { const v = new THREE.Vector3().fromBufferAttribute(p, i + j).applyMatrix4(mesh.matrixWorld); v.y = 0; return v })
      const t = new THREE.Triangle(...vs)
      if (t.getArea() > 1e-10) out.push(t)
    }
  })
  return out
}
function distance(tris, x, z) {
  const pt = new THREE.Vector3(x, 0, z)
  const q = new THREE.Vector3()
  let d = Infinity
  for (const t of tris) { t.closestPointToPoint(pt, q); d = Math.min(d, pt.distanceTo(q)) }
  return d
}
// 하위 타격 h의 그림 조각(이름 붙은 그룹)과 판정(몸 0.192u)이 격자 위에서 일치한다.
function oracle(s, h, part) {
  part.scale.set(1, 1, 1) // 등장 애니메이션 배율(그림만)은 빼고 실제 크기로 대조한다
  const tris = triangles(part)
  expect(tris.length).toBeGreaterThan(0)
  let inside = 0
  for (let ix = 0; ix < 25; ix += 1) for (let iz = 0; iz < 25; iz += 1) {
    const x = s.originXZ[0] - 6 + ix * 0.51
    const z = s.originXZ[1] - 6 + iz * 0.53 + 3
    const d = distance(tris, x, z)
    if (Math.abs(d - 0.192) < 1e-4) continue
    const expected = d <= 0.192
    expect(bossSpecialHitContains(s, h, h.strikeAtMs, x, z, expansionPolygonContains), `${s.patternId}#${h.index} ${x},${z}`).toBe(expected)
    if (expected) inside += 1
  }
  expect(inside).toBeGreaterThan(0)
}

describe('결재 라인(B10)', () => {
  it('도장마다 따로 그린 빨간 원 = 그 도장 판정, 찍힌 뒤 「결재」 잉크가 2초 남고, 한 root가 recovery까지 간다', () => {
    const { state, a, s } = cast('B10', 0, { stageId: 'stage5', halfX: 9.36, halfZ: 16 })
    const group = new THREE.Group()
    const cache = new Map()
    syncExpansionTelegraphs(group, cache, expansionAttackSnapshots)
    const root = group.children[0]
    expect(root.userData.bossSpecial).toBe('stamp_line')
    for (const h of s.hits) oracle(s, h, root.getObjectByName(`b10-stamp-${h.index}`))
    const parts = root.userData.parts
    expect(parts.every((p) => p.fill.color.getHexString() === new THREE.Color(TELEGRAPH_PALETTE.danger).getHexString())).toBe(true)
    a.playerX = 6; a.playerZ = -6
    const step = (ms) => { a.deltaMs = ms; stepExpansionAttack(state, a); syncExpansionTelegraphs(group, cache, expansionAttackSnapshots) }
    step(1010) // 첫 도장 찍힘
    expect(group.children[0]).toBe(root)
    expect(parts[0].ink?.opacity ?? 0.9).toBeGreaterThan(0.5)
    expect(parts[1].ink?.opacity ?? 0).toBe(0)
    step(1000) // 2,010ms: 네 도장 모두 찍혔다 → recovery, 원은 사라지고 잉크만
    expect(s.phase).toBe('recovery')
    expect(group.children[0]).toBe(root)
    expect(parts.every((p) => !p.area.visible)).toBe(true)
    step(1800) // 3,810ms: 마지막 잉크(1,750 + 2,000) 거의 다 빠짐
    expect(parts[3].ink ? parts[3].ink.opacity : 0).toBeLessThan(0.2)
    step(100) // 3,910ms: 스냅샷 끝 → 그림도 지운다
    expect(group.children).toHaveLength(0)
  })
})

describe('교가 제창 3절(B05)', () => {
  it('절마다 예고 시작에 나타나 1.4초 뒤 타격, 그림 = 그 절 판정, 타격 뒤 페이드', () => {
    const { state, a, s } = cast('B05', 1, { x: 0, z: -11, playerX: 0, playerZ: -6, stageId: 'stage6', halfX: 8.5, halfZ: 14 })
    const group = new THREE.Group()
    const cache = new Map()
    syncExpansionTelegraphs(group, cache, expansionAttackSnapshots)
    const root = group.children[0]
    expect(root.userData.bossSpecial).toBe('cross_seq')
    const verse = (k) => root.userData.parts[k]
    expect(verse(0).area.visible).toBe(true)
    expect(verse(1).area.visible).toBe(false)
    for (const h of s.hits) oracle(s, h, verse(h.index).area)
    a.playerX = 7; a.playerZ = 10
    const step = (ms) => { a.deltaMs = ms; stepExpansionAttack(state, a); syncExpansionTelegraphs(group, cache, expansionAttackSnapshots) }
    step(950)
    expect(verse(1).area.visible).toBe(true) // 900ms에 2절 예고
    expect(verse(0).fill.opacity).toBeGreaterThan(0)
    step(500) // 1,450ms: 1절 타격
    expect(verse(0).fill.color.getHexString()).toBe(new THREE.Color(TELEGRAPH_PALETTE.dangerStrike).getHexString())
    step(800) // 2,250ms: 1절은 페이드가 끝나 숨는다
    expect(verse(0).area.visible).toBe(false)
    expect(group.children[0]).toBe(root)
  })
})

describe('레벨테스트 시험지(B11)', () => {
  it('3×3 시험지 + X 칸만 빨강(판정 그대로), O 칸은 표시만', () => {
    const { s } = cast('B11', 0, { x: 0, z: 10, playerX: 0, playerZ: 0, hpRatio: 0.5 })
    expect(s.special).toBe('test_grid')
    const root = createExpansionTelegraphVisual(s)
    expect(root.getObjectByName('b11-test-paper')).toBeTruthy()
    oracle(s, s.hits[0], root.getObjectByName('b11-test-x-cells'))
    disposeExpansionTelegraphVisual(root)
  })

  // 2026-12-13 QA: X/O 글자가 예고 시작부터 다 보여 빨간 펜이 칸마다 채점하는 게 안 보였다 → 글자 불투명도 = 소품과 같은 펜 일정.
  it('X 글자는 펜이 그 칸의 두 획을 다 그은 순간 켜지고(모두 타격 150ms 전), O 글자는 펜 일정에 맞춰 하나씩 튀어나온다 — 빨간 칸 채움은 그대로', async () => {
    const { s } = cast('B11', 0, { x: 0, z: 10, playerX: 0, playerZ: 0, hpRatio: 0.5 })
    // 글자 텍스처는 캔버스가 필요하다(jsdom에는 2d 컨텍스트가 없다) → 그리기 호출만 받는 가짜 컨텍스트 + 새 모듈(글자 캐시 비움).
    const ctx = { clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fillText() {} }
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ctx)
    vi.resetModules()
    const view = await import('./bossSpecialTelegraphs.js')
    const sched = await import('./bossProps/b11PenSchedule.js')
    try {
      const root = view.createBossSpecialVisual(s)
      const { glyphs, fill } = root.userData.parts
      expect(glyphs).toHaveLength(9)
      const xs = glyphs.filter((g) => g.isX)
      expect(xs.map((g) => g.cell).sort()).toEqual([...s.gridXCells].sort())
      const plan = sched.b11PenPlan(s.hits[0].strikeAtMs)
      const order = sched.b11GridOrder(s, sched.createB11GridOrder())
      const at = (t) => { s.elapsedMs = t; view.updateBossSpecialVisual(root, s) }
      at(plan.startMs)
      for (const g of glyphs) expect(g.mat.opacity, `cell ${g.cell} at pen start`).toBe(0)
      expect(fill.opacity).toBeGreaterThan(0) // 빨간 칸 채움은 예고 시작부터(그대로)
      for (const g of xs) {
        const done = sched.b11XCellDoneMs(plan, order.penSlot[g.cell], order.penCount)
        at(done - 1)
        expect(g.mat.opacity).toBe(0)
        at(done)
        expect(g.mat.opacity).toBeCloseTo(0.95, 6)
        expect(done).toBeLessThanOrEqual(s.hits[0].strikeAtMs - 150)
      }
      at(s.hits[0].strikeAtMs - 1)
      for (const g of glyphs) expect(g.mat.opacity, `cell ${g.cell} before the hit`).toBeGreaterThan(0.85) // 모든 X·O가 타격 전에 다 보인다
      // O: 순번 시각 전엔 0, 그 뒤 팝(배율 1.15 넘었다가 1).
      const o = glyphs.find((g) => !g.isX)
      const pop = sched.b11SafeCellPopMs(plan, order.safeSlot[o.cell], order.safeCount)
      at(pop - 1); expect(o.mat.opacity).toBe(0)
      at(pop + 0.6 * sched.B11_PEN_SCHEDULE.oPopMs); expect(o.mat.opacity).toBeCloseTo(0.9, 6); expect(o.mesh.scale.x).toBeCloseTo(1.15, 6)
      at(pop + sched.B11_PEN_SCHEDULE.oPopMs); expect(o.mesh.scale.x).toBeCloseTo(1, 9)
      view.disposeBossSpecialVisual(root)
    } finally {
      spy.mockRestore()
      vi.resetModules()
    }
  })
})

describe('끝나지 않는 훈화(B05)', () => {
  it('셰이더 고리 = 판정 수식(반지름·틈), 노란 화살표가 틈 방향을 가리킨다', () => {
    const { s } = cast('B05', 0, { x: 0, z: -11, playerX: 0, playerZ: -6, stageId: 'stage6', halfX: 8.5, halfZ: 14 })
    expect(s.special).toBe('wave_rings')
    const root = createExpansionTelegraphVisual(s)
    const { material, arrows } = root.userData.parts
    expect(material.uniforms.uHalfGap.value).toBeCloseTo(s.ringGapRad / 2, 9)
    expect(material.uniforms.uWidth.value).toBe(0.8)
    expect([material.uniforms.uGap.value.x, material.uniforms.uGap.value.y, material.uniforms.uGap.value.z]).toEqual([0, 1, 2].map((k) => expect.closeTo(waveRingGapCenter(s, k), 6)))
    // 화살표 k는 틈 k 방향(pivot y 회전 = 틈 중심 각).
    arrows.forEach((arrow, k) => expect(arrow.pivot.rotation.y).toBeCloseTo(waveRingGapCenter(s, k), 6))
    expect(arrows[0].mat.color.getHexString()).toBe(new THREE.Color(TELEGRAPH_PALETTE.caution).getHexString())
    for (const t of [500, 1700, 2300, 3100, 4500]) {
      s.elapsedMs = t
      // update는 레이어가 부르는 것과 같다.
      const group = new THREE.Group(); const cache = new Map()
      syncExpansionTelegraphs(group, cache, [s])
      const live = group.children[0].userData.parts.material.uniforms.uOuter.value
      const want = [0, 1, 2].map((k) => { const r = waveRingOuterRadius(s, k, t); return Number.isFinite(r) ? r : -1 })
      expect([live.x, live.y, live.z]).toEqual(want.map((v) => expect.closeTo(v, 6)))
      syncExpansionTelegraphs(group, cache, [])
    }
    disposeExpansionTelegraphVisual(root)
  })
})

describe('학원 차량 호출(B11)', () => {
  it('승합차 길은 확장 레이어가 그리지 않는다(VillageBus.jsx의 노랑/검정 빗금만)', () => {
    const lane = { special: 'van_lane', shape: 'lane', hits: [], originXZ: [0, 0], phase: 'windup', elapsedMs: 0, windupMs: 1400 }
    expect(createExpansionTelegraphVisual(lane)).toBeNull()
  })
})
