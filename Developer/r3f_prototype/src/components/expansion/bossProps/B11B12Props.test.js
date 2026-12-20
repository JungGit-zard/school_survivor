// 2026-12-13 보스 공격 소품 W4(plan_v2) — B11 학원 원장(S7) · B12 상인회장(S8) 소품 고정.
// 시각 = 규칙 값(expansionContent 패턴 · bossSpecials 하위 타격)에서 나온다 · 크기 ≤ 판정 · 외곽선 규칙 · Math.random 없음 · 풀 상한.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { buildMiniBoss } from '../../../lib/miniBossGeometry.js'
import { readMiniZombieScene } from '../../../lib/miniZombieGeometry.js'
import { createOutlineGeometry } from '../../../lib/projectileZombieShotGeometry.js'
import { EXPANSION_BOSSES } from '../../../lib/expansionContent.js'
import { applyBossSpecial, testGridCellOffset } from '../../../lib/bossSpecials.js'
import { B12_PATTERN_POSES, MINI_BOSS_POSE_PROPS, MINI_BOSS_POSES, getMiniBossVisual, isMiniBossPosePropVisible } from '../../../lib/miniBossRoster.js'
import { MINI_PALETTE_SLOT_INDEX } from '../../../lib/miniZombieRoster.js'
import { VILLAGE_BOSS_POSE_PROPS } from '../../../lib/villageBossProps.js'
import {
  B11_BOSS_PROPS, B11_LEAFLETS, B11_LEAFLET_HALF_DIAGONAL, B11_PEN, B11_PEN_STROKE_LENGTH,
  b11Hash01, b11LeafletHeight, b11LeafletTarget, b11LeafletTimes, b11PenPlan, b11PenState, b11Seed,
} from './B11.js'
import { B12_BOSS_PROPS, B12_SNAP, b12SnapAlong, b12SnapScale } from './B12.js'
import { B11_PEN_SCHEDULE, b11GridOrder, b11OPopScale, b11SafeCellPopMs, b11XCellDoneMs, createB11GridOrder } from './b11PenSchedule.js'
import { B12_ABACUS_BEAD_ROWS, B12_ABACUS_FRAME, B12_ABACUS_SIZE, MARKET_BOSS_PROPS } from '../../../lib/marketBossProps.js'
import { MINI_PALETTE_SLOTS } from '../../../lib/miniZombieRoster.js'
import { bossPropModulesForStage, createBossPropRuntime, disposeBossProps, resetBossProps, syncBossProps } from '../ExpansionBossPropLayer.jsx'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const DEG = Math.PI / 180
const B11 = EXPANSION_BOSSES.B11
const B12 = EXPANSION_BOSSES.B12
const FLYER = B11.patterns.find((p) => p.id === 'b11_p1')
const GRID = B11.patterns.find((p) => p.id === 'b11_p2')
const ABACUS = B12.patterns.find((p) => p.id === 'b12_p1')

const _m = new THREE.Matrix4(); const _p = new THREE.Vector3(); const _q = new THREE.Quaternion(); const _s = new THREE.Vector3()
function instanceAt(mesh, i) { mesh.getMatrixAt(i, _m); _m.decompose(_p, _q, _s); return { p: _p.clone(), q: _q.clone(), s: _s.clone(), hidden: _s.lengthSq() < 1e-12 } }

// 스냅샷 = 런타임 buildSnapshot과 같은 필드(+ 특수기는 실제 bossSpecials.applyBossSpecial).
function flyerSnapshot({ ox = 0, oz = 0, yaw = 0, elapsedMs = 0, attackId = 'B11#1:0', safetyPolygons } = {}) {
  return { ...FLYER, attackId, key: 'B11#1', patternId: 'b11_p1', originXZ: [ox, oz], directionXZ: [Math.sin(yaw), Math.cos(yaw)], yaw, elapsedMs, phase: 'windup', safetyPolygons }
}
function gridSnapshot({ px = 0, pz = 0, enraged = false, castIndex = 0, elapsedMs = 0, attackId = 'B11#1:1' } = {}) {
  const s = { ...GRID, attackId, key: 'B11#1', patternId: 'b11_p2', originXZ: [px, pz], directionXZ: [0, 1], yaw: 0, elapsedMs, phase: 'windup', safetyBounds: { halfX: 40, halfZ: 40 } }
  applyBossSpecial(s, GRID, { x: px, z: pz + 5, playerX: px, playerZ: pz }, { enraged, castIndex, attempt: 0 })
  return s
}
function abacusSnapshot({ ox = 0, oz = 0, yaw = 0, enraged = false, elapsedMs = 0, attackId = 'B12#1:0' } = {}) {
  const s = { ...ABACUS, attackId, key: 'B12#1', patternId: 'b12_p1', originXZ: [ox, oz], directionXZ: [Math.sin(yaw), Math.cos(yaw)], yaw, elapsedMs, phase: 'windup' }
  applyBossSpecial(s, ABACUS, { x: ox, z: oz, playerX: ox + Math.sin(yaw) * 3, playerZ: oz + Math.cos(yaw) * 3 }, { enraged, castIndex: 0, attempt: 0, obstacles: [] })
  return s
}
function phaseAt(s, t) { return t < s.windupMs ? 'windup' : t < s.windupMs + s.activeMs ? 'active' : 'recovery' }
function stage(stageId) {
  const parent = new THREE.Group()
  const runtime = createBossPropRuntime(parent, bossPropModulesForStage(stageId))
  return { parent, runtime, state: runtime.entries[0].state }
}
function frame(runtime, snapshots) {
  const map = new Map()
  for (const s of snapshots) map.set(s.attackId, s)
  syncBossProps(runtime, map)
}

describe('B11 전단지 폭풍 — 시각은 b11_p1 규칙 값에서', () => {
  it('700ms 발사 · 1000ms 착지(= windupMs) · 회복(1350ms) 첫 200ms에 사라짐', () => {
    expect(FLYER).toMatchObject({ windupMs: 1000, activeMs: 350, recoveryMs: 1000, rangeUnits: 6, angleDeg: 60, shape: 'sector' })
    const t = b11LeafletTimes(FLYER.windupMs, FLYER.activeMs)
    expect(t).toEqual({ launchMs: 700, landMs: 1000, vanishStartMs: 1350, vanishEndMs: 1550 })
    expect(B11_LEAFLETS.count).toBe(24)
  })

  it('목표: 반경 ≤ 5.8u(가장 먼 장 = 5.8u), ±28° 안, 종이 모서리까지 판정 부채꼴(±30° · 6u) 안', () => {
    const out = { angleOffsetRad: 0, radiusUnits: 0 }
    for (const id of ['B11#1:0', 'B11#1:3', 'B11#2:7', 'x', '']) {
      const seed = b11Seed(id)
      let far = 0
      for (let i = 0; i < 24; i += 1) {
        b11LeafletTarget(seed, i, out)
        expect(out.radiusUnits).toBeLessThanOrEqual(5.8 + 1e-9)
        expect(Math.abs(out.angleOffsetRad)).toBeLessThanOrEqual(28 * DEG + 1e-9)
        expect(out.radiusUnits + B11_LEAFLET_HALF_DIAGONAL).toBeLessThanOrEqual(FLYER.rangeUnits)
        expect(Math.abs(out.angleOffsetRad) + Math.asin(B11_LEAFLET_HALF_DIAGONAL / out.radiusUnits)).toBeLessThanOrEqual(FLYER.angleDeg / 2 * DEG)
        far = Math.max(far, out.radiusUnits)
      }
      expect(far).toBeCloseTo(5.8, 9)
    }
    // 해시는 결정적(같은 공격 = 같은 흩뿌림), 공격마다 다르다.
    expect(b11Hash01(b11Seed('a'), 3, 1)).toBe(b11Hash01(b11Seed('a'), 3, 1))
    expect(b11Hash01(b11Seed('a'), 3, 1)).not.toBe(b11Hash01(b11Seed('b'), 3, 1))
  })

  it('실제 소품 인스턴스: 발사 전 숨김 · 비행 중 바깥 2u(반경 ≥ 3.8u)는 높이 ≤ 0.6u · 1000ms에 바닥 · 부채꼴 안 · 회복 뒤 숨김', () => {
    const { runtime, state, parent } = stage('stage7')
    const yaw = 0.7
    const ox = 3; const oz = -2
    const s = flyerSnapshot({ ox, oz, yaw })
    const paper = state.meshes.paper
    const check = (t) => { s.elapsedMs = t; s.phase = phaseAt(s, t); frame(runtime, [s]) }
    check(0)
    check(699)
    expect(paper.visible).toBe(false)
    for (let i = 0; i < 24; i += 1) expect(instanceAt(paper, i).hidden).toBe(true)
    let maxR = 0
    for (let t = 700; t <= 1000; t += 10) {
      check(t)
      expect(paper.visible).toBe(true)
      for (let i = 0; i < 24; i += 1) {
        const { p, hidden } = instanceAt(paper, i)
        expect(hidden).toBe(false)
        const dx = p.x - ox; const dz = p.z - oz
        const r = Math.hypot(dx, dz)
        if (r >= B11_LEAFLETS.maxRadiusUnits - B11_LEAFLETS.outerBandUnits) expect(p.y).toBeLessThanOrEqual(B11_LEAFLETS.outerBandMaxHeightUnits)
        // 발사점 · 목표 모두 부채꼴 안 → 직선 경로도 안(볼록).
        let a = Math.atan2(dx, dz) - yaw
        a = Math.atan2(Math.sin(a), Math.cos(a))
        expect(Math.abs(a)).toBeLessThanOrEqual(28 * DEG + 1e-6)
        maxR = Math.max(maxR, r)
      }
    }
    expect(maxR).toBeCloseTo(5.8, 4)
    check(1000)
    for (let i = 0; i < 24; i += 1) {
      const { p, q } = instanceAt(paper, i)
      expect(p.y).toBeCloseTo(B11_LEAFLETS.landHeightUnits, 6)
      // 착지하면 바닥에 눕는다(위 = +y).
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y).toBeCloseTo(1, 6)
    }
    check(1349)
    expect(instanceAt(paper, 0).s.x).toBeCloseTo(1, 6)
    check(1450)
    expect(instanceAt(paper, 0).s.x).toBeCloseTo(0.5, 6)
    check(1550)
    expect(paper.visible).toBe(false)
    expect(b11LeafletHeight(0)).toBe(B11_LEAFLETS.launchHeightUnits)
    disposeBossProps(runtime)
    expect(parent.children).toHaveLength(0)
  })

  it('판정 다각형이 장애물로 잘렸으면 전단지도 그 안쪽에서 멈춘다', () => {
    const { runtime, state } = stage('stage7')
    // 반경 3u에서 잘린 부채꼴(다각형 = 판정 기하 그대로라고 가정).
    const poly = [[0, 0]]
    for (let k = 0; k <= 12; k += 1) { const a = (-30 + 5 * k) * DEG; poly.push([Math.sin(a) * 3, Math.cos(a) * 3]) }
    const s = flyerSnapshot({ elapsedMs: 1000, safetyPolygons: [poly] })
    frame(runtime, [s])
    for (let i = 0; i < 24; i += 1) {
      const { p, hidden } = instanceAt(state.meshes.paper, i)
      if (!hidden) expect(Math.hypot(p.x, p.z) + B11_LEAFLET_HALF_DIAGONAL).toBeLessThanOrEqual(3 + 1e-3)
    }
    disposeBossProps(runtime)
  })
})

describe('B11 레벨테스트 — 빨간 펜 X · 연필 O', () => {
  it('펜 일정 = 피해 시각(hits[0].strikeAtMs = windupMs)에서: 마지막 획은 타격 150ms 전에 끝난다(평소 1400ms · 격노 1200ms)', () => {
    for (const enraged of [false, true]) {
      const s = gridSnapshot({ enraged })
      expect(s.hits[0].strikeAtMs).toBe(enraged ? 1200 : 1400)
      const plan = b11PenPlan(s.hits[0].strikeAtMs)
      expect(plan.endMs).toBe(s.hits[0].strikeAtMs - 150)
      const n = s.gridXCells.length
      expect(n).toBe(enraged ? 5 : 4)
      const out = {}
      b11PenState(plan.endMs - 1, plan, n, out)
      expect(out.cell).toBe(n - 1)
      b11PenState(plan.endMs, plan, n, out)
      expect(out.segment).toBe('done')
    }
  })

  it('실제 소품: 펜이 X 칸(피해 칸 = cellOffsetsUnits)을 차례로 두 획씩 긋고(긋는 칸만 잉크), 펜은 타격 순간 사라지며, 외곽선은 1.08', () => {
    const { runtime, state } = stage('stage7')
    const px = -4; const pz = 6
    const s = gridSnapshot({ px, pz })
    const { ink, pen, penOutline } = state.meshes
    const strike = s.hits[0].strikeAtMs
    const plan = b11PenPlan(strike)
    const n = s.gridXCells.length
    const run = (t) => { s.elapsedMs = t; s.phase = phaseAt(s, t); frame(runtime, [s]) }
    let sawPen = false
    for (let t = 0; t < strike; t += 8) {
      run(t)
      // 잉크는 지금 긋는 칸(펜 상태 cell)에만 — 다 그은 칸은 바닥 글자 X가 이어받는다(겹쳐 그리지 않는다).
      const pstate = b11PenState(t, plan, n, {})
      for (let k = 0; k < n; k += 1) {
        for (let stroke = 0; stroke < 2; stroke += 1) {
          const drawn = k === pstate.cell ? (stroke === 0 ? pstate.drawn1 : pstate.drawn2) : 0
          const it = instanceAt(ink, k * 2 + stroke)
          expect(it.hidden, `t ${t} cell ${k} stroke ${stroke}`).toBe(!(drawn > 0))
          if (drawn > 0) expect(it.s.z).toBeCloseTo(B11_PEN_STROKE_LENGTH * Math.min(1, drawn), 6)
        }
        // 다 그은 칸(글자 X 켜짐) = 잉크 숨김.
        if (t >= b11XCellDoneMs(plan, k, n)) { expect(instanceAt(ink, k * 2).hidden).toBe(true); expect(instanceAt(ink, k * 2 + 1).hidden).toBe(true) }
      }
      if (!pen.visible) continue
      sawPen = true
      const body = instanceAt(pen, 0)
      const hull = instanceAt(penOutline, 0)
      if (!body.hidden) expect(hull.s.x / body.s.x).toBeCloseTo(B11_PEN.outlineScale, 6)
      // 펜 촉과 꽁무니의 바닥 자리는 시험지(3×3 = 4.8u) 안.
      const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(body.q).multiplyScalar(B11_PEN.lengthUnits / 2 * body.s.x)
      for (const sign of [-1, 1]) {
        const x = body.p.x + axis.x * sign - px; const z = body.p.z + axis.z * sign - pz
        expect(Math.abs(x)).toBeLessThanOrEqual(GRID.cellUnits * 1.5 + 1e-6)
        expect(Math.abs(z)).toBeLessThanOrEqual(GRID.cellUnits * 1.5 + 1e-6)
      }
    }
    expect(sawPen).toBe(true)
    // 각 칸의 두 번째 획 거의 끝: 두 획 길이 = X 무늬 대각선, 획 시작점 = 칸 가운데 ± 0.351u(글자 X와 같은 자리).
    s.cellOffsetsUnits.forEach(([dx, dz], k) => {
      run(b11XCellDoneMs(plan, k, n) - 0.5)
      const first = instanceAt(ink, k * 2)
      expect(first.hidden).toBe(false)
      expect(first.s.z).toBeCloseTo(B11_PEN_STROKE_LENGTH, 6)
      for (let stroke = 0; stroke < 2; stroke += 1) {
        const it = instanceAt(ink, k * 2 + stroke)
        expect(Math.abs(it.p.x - (px + dx))).toBeCloseTo(B11_PEN.inkHalfUnits, 6)
        expect(Math.abs(it.p.z - (pz + dz))).toBeCloseTo(B11_PEN.inkHalfUnits, 6)
      }
    })
    run(strike)
    expect(pen.visible).toBe(false)
    run(strike + GRID.activeMs)
    expect(ink.visible).toBe(false)
    disposeBossProps(runtime)
  })

  it('펜 일정(소품·바닥 글자 공용): 펜 순번 = 피해 칸 순서, 모든 X는 타격 150ms 전에 다 그어지고, O는 그 사이에 하나씩 튀어나온다', () => {
    for (const enraged of [false, true]) {
      const s = gridSnapshot({ px: 2, pz: -3, enraged })
      const order = b11GridOrder(s, createB11GridOrder())
      const n = s.gridXCells.length
      expect(order.penCount).toBe(n)
      s.gridXCells.forEach((cell, k) => expect(order.penSlot[cell]).toBe(k))
      const safe = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !s.gridXCells.includes(i))
      expect(order.safeCount).toBe(safe.length)
      safe.forEach((cell, j) => expect(order.safeSlot[cell]).toBe(j))
      const strike = s.hits[0].strikeAtMs
      const plan = b11PenPlan(strike)
      let prev = plan.startMs
      for (let k = 0; k < n; k += 1) {
        const done = b11XCellDoneMs(plan, k, n)
        expect(done).toBeGreaterThan(prev) // 칸마다 차례로(한꺼번에 보이지 않는다)
        prev = done
        // 펜 상태와 같은 경계: 그 시각에 펜은 다음 칸으로 넘어가 있다.
        expect(b11PenState(done + 0.01, plan, n, {}).cell).toBeGreaterThan(k)
        expect(b11PenState(done - 0.01, plan, n, {}).cell).toBe(k)
      }
      expect(prev).toBeCloseTo(strike - B11_PEN_SCHEDULE.finishLeadMs, 9)
      // 펜이 안 긋는 칸(맵 끝으로 잘림)도 타격 전에 보인다.
      expect(b11XCellDoneMs(plan, -1, n)).toBe(plan.endMs)
      for (let j = 0; j < safe.length; j += 1) {
        const pop = b11SafeCellPopMs(plan, j, safe.length)
        expect(pop).toBeGreaterThan(plan.startMs)
        expect(pop + B11_PEN_SCHEDULE.oPopMs).toBeLessThan(strike) // 다 튀어나온 뒤에 타격
        expect(b11OPopScale(pop - 1, pop)).toBe(0)
        expect(b11OPopScale(pop + B11_PEN_SCHEDULE.oPopMs, pop)).toBeCloseTo(1, 9)
      }
    }
  })

  it('잉크 X는 칸을 조금만 가린다(획 폭 = 글자 X 선 굵기 0.156u — 빨간 채움 70% 이상 보임), 펜 바닥 자리 ≤ 한 칸', () => {
    // 잉크 획 = 글자 X(128px 텍스처 · 선 16px · 칸 1.6u × 0.78 판)와 같은 굵기·자리 → 잉크 → 글자로 바뀌어도 그림이 그대로다.
    expect(B11_PEN.inkWidthUnits).toBeCloseTo((16 / 128) * GRID.cellUnits * 0.78, 3)
    expect(B11_PEN.inkHalfUnits).toBeCloseTo((36 / 128) * GRID.cellUnits * 0.78, 3)
    expect(B11_PEN.inkColor).toBe(0xc81e32)
    const cellArea = GRID.cellUnits ** 2
    const inkArea = 2 * B11_PEN_STROKE_LENGTH * B11_PEN.inkWidthUnits
    expect(inkArea / cellArea).toBeLessThan(0.3)
    expect(B11_PEN.lengthUnits * Math.sin(B11_PEN.tiltRad) + B11_PEN.radiusUnits * 2).toBeLessThan(GRID.cellUnits)
  })
})

describe('B11 가방 뚜껑 포즈 소품', () => {
  it('전단지 폭풍 예고·실행에만 보이고, 팔레트 칸은 이미 구운 칸이다', () => {
    const props = MINI_BOSS_POSE_PROPS.B11
    expect(props).toBe(VILLAGE_BOSS_POSE_PROPS.B11)
    expect(props.length).toBeGreaterThan(0)
    expect(new Set(props.map((p) => p.name)).size).toBe(props.length)
    for (const p of props) {
      expect(p.part).toBe('armL')
      expect(MINI_PALETTE_SLOT_INDEX[p.slot]).toBeGreaterThanOrEqual(0)
      expect(p.position).toHaveLength(24)
      expect(p.index).toHaveLength(36)
      expect(isMiniBossPosePropVisible(p, 'b11_p1', 'windup')).toBe(true)
      expect(isMiniBossPosePropVisible(p, 'b11_p1', 'active')).toBe(true)
      expect(isMiniBossPosePropVisible(p, 'b11_p1', 'recovery')).toBe(false)
      expect(isMiniBossPosePropVisible(p, 'b11_p2', 'windup')).toBe(false)
      expect(isMiniBossPosePropVisible(p, null, null)).toBe(false)
    }
  })

  it('전단지 3장은 종이라 외곽선 헐이 없고(outlineGeometry null), 뚜껑·안감은 loose 외곽선을 받는다', async () => {
    const PAPER = ['flyerPeekA', 'flyerPeekB', 'flyerPeekStripe']
    const SOLID = ['briefcaseLidOpen', 'briefcaseLidLining']
    for (const p of VILLAGE_BOSS_POSE_PROPS.B11) expect(p.outline === false, p.name).toBe(PAPER.includes(p.name))
    // 실제 GLB로 MiniBossMesh와 같은 빌드(buildMiniBoss)를 돌린다.
    const bytes = readFileSync(resolve(process.cwd(), 'src/assets/models/kenney_mini/mini_zombies_kenney.glb'))
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    loader.register(() => ({ name: 'test_stub_textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }))
    await MeshoptDecoder.ready
    const ab = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(ab).set(bytes)
    const gltf = await new Promise((done, fail) => loader.parse(ab, '', done, fail))
    const built = buildMiniBoss(readMiniZombieScene(gltf.scene), 'B11', createOutlineGeometry)
    const byName = new Map(built.poseProps.map((p) => [p.name, p]))
    expect([...byName.keys()].sort()).toEqual([...PAPER, ...SOLID].sort())
    for (const name of PAPER) {
      expect(byName.get(name).geometry, name).toBeTruthy()
      expect(byName.get(name).outlineGeometry, name).toBeNull()
    }
    for (const name of SOLID) expect(byName.get(name).outlineGeometry, name).not.toBeNull()
  })
})

describe('B12 주판알 — 딱 이펙트 · 가슴 앞 주판 자세', () => {
  it('딱 = 알마다 strikeAtMs(1000~1300ms, 격노 1500~1800ms)부터 120ms, 자리 = 직선 방향 0.5u(rayLengthsUnits까지만)', () => {
    for (const enraged of [false, true]) {
      const { runtime, state } = stage('stage8')
      const s = abacusSnapshot({ ox: 2, oz: 1, yaw: -0.4, enraged })
      expect(s.hits.map((h) => h.strikeAtMs).slice(0, 7)).toEqual([1000, 1050, 1100, 1150, 1200, 1250, 1300])
      if (enraged) expect(s.hits.slice(7).map((h) => h.strikeAtMs)).toEqual([1500, 1550, 1600, 1650, 1700, 1750, 1800])
      s.hits.forEach((h, i) => {
        for (const [dt, live] of [[-1, false], [0, true], [119, true], [120, false]]) {
          s.elapsedMs = h.strikeAtMs + dt
          frame(runtime, [s])
          const it = instanceAt(state.snaps, i)
          expect(it.hidden, `hit ${i} dt ${dt}`).toBe(!live)
          if (live) {
            const a = s.rayAnglesRad[h.index]
            expect(it.p.x).toBeCloseTo(2 + Math.sin(a) * 0.5, 6)
            expect(it.p.z).toBeCloseTo(1 + Math.cos(a) * 0.5, 6)
            expect(it.p.y).toBeCloseTo(B12_SNAP.heightUnits, 6)
          }
        }
      })
      disposeBossProps(runtime)
    }
    expect(b12SnapScale(0)).toBeCloseTo(0.5, 9)
    expect(b12SnapScale(B12_SNAP.durationMs * B12_SNAP.peakAt)).toBeCloseTo(B12_SNAP.peakScale, 9)
    expect(b12SnapScale(B12_SNAP.durationMs)).toBe(0)
  })

  it('막힌 직선: 짧게 막히면 그 길이에서, 아예 막히면(알이 안 나감) 딱도 없다', () => {
    const s = abacusSnapshot()
    s.rayLengthsUnits = s.rayLengthsUnits.slice()
    s.rayLengthsUnits[2] = 0.3
    s.rayLengthsUnits[4] = 0
    expect(b12SnapAlong(s, 2)).toBeCloseTo(0.3, 9)
    expect(b12SnapAlong(s, 4)).toBe(-1)
    expect(b12SnapAlong(s, 3)).toBe(0.5)
  })

  it('예고 자세 = 주판을 배 앞 · 턱 아래로(abacusChest, warn과 같은 객체), 실행은 그대로 lean', () => {
    const P = MINI_BOSS_POSES.B12
    expect(B12_PATTERN_POSES.b12_p1.warn).toBe('abacusChest')
    expect(B12_PATTERN_POSES.b12_p2.warn).toBe('abacusChest')
    expect(P.abacusChest).toBe(P.warn)
    const visual = getMiniBossVisual('B12')
    expect(visual.poseFor('warn', 'b12_p1')).toBe(P.abacusChest)
    expect(visual.poseFor('charge', 'b12_p2')).toBe(P.lean)
    expect(visual.poseFor('warn', 'b12_shutter')).toBe(P.shutterPull)
    // MiniBossMesh는 팔 x·z만 쓴다 → y는 0(예전 y −1.6은 적용되지 않아 주판이 몸 옆으로 뻗었다).
    expect(P.abacusChest).toEqual({ armL: [-1.06, 0, -0.21], armR: [-0.72, 0, 0.42], torso: [-0.06, 0, 0] })
    expect(MINI_BOSS_POSE_PROPS.B12).toEqual([])
  })

  // 2026-12-13 QA: 가슴 앞 주판이 게임 카메라에서 짙은 갈색 덩어리로 보이고 얼굴 아래를 가렸다(qa/sheets/B12_close.png).
  it('주판 = 속이 빈 밝은 틀 + 짙은 판 + 밝은 알(대비), 기존 팔레트 칸만', () => {
    const parts = MARKET_BOSS_PROPS.B12.props.filter((p) => p.name.startsWith('abacus') || p.name.startsWith('bead'))
    const color = (slot) => MINI_PALETTE_SLOTS.find(([name]) => name === slot)[1]
    const lum = (hex) => 0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255)
    const frame = parts.filter((p) => p.name.startsWith('abacusFrame'))
    const board = parts.find((p) => p.name === 'abacusBoard')
    const beads = parts.filter((p) => p.name.startsWith('bead'))
    expect(frame).toHaveLength(4) // 레일 4개(상자 하나가 알을 감싸던 예전 틀 아님)
    expect(beads).toHaveLength(15)
    for (const p of parts) expect(MINI_PALETTE_SLOT_INDEX[p.slot], p.slot).toBeGreaterThanOrEqual(0)
    for (const f of frame) expect(lum(color(f.slot))).toBeGreaterThan(lum(color('woodBrown'))) // 예전 틀보다 밝은 나무
    const lightBeads = beads.filter((b) => lum(color(b.slot)) > 200)
    expect(lightBeads.length).toBeGreaterThanOrEqual(12)
    expect(lum(color('pagesWhite')) - lum(color(board.slot))).toBeGreaterThan(150) // 밝은 알 ↔ 짙은 판
    // 주판 로컬로 되돌려 본다: 알은 판 위로 솟고(레일보다 앞), 레일은 알 자리(u·v)를 덮지 않는다.
    const { origin, u, v, w } = B12_ABACUS_FRAME
    const local = (p) => {
      const out = { u: [Infinity, -Infinity], v: [Infinity, -Infinity], w: [Infinity, -Infinity] }
      for (let i = 0; i < p.position.length; i += 3) {
        const d = [p.position[i] - origin[0], p.position[i + 1] - origin[1], p.position[i + 2] - origin[2]]
        for (const [key, axis] of [['u', u], ['v', v], ['w', w]]) {
          const x = d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]
          out[key][0] = Math.min(out[key][0], x); out[key][1] = Math.max(out[key][1], x)
        }
      }
      return out
    }
    const railTop = Math.max(...frame.map((f) => local(f).w[1]))
    for (const b of beads) {
      const lb = local(b)
      expect(lb.w[1]).toBeGreaterThan(railTop)
      expect(lb.w[0]).toBeGreaterThanOrEqual(local(board).w[1] - 1e-3)
      expect(Math.abs(lb.u[0]) <= B12_ABACUS_SIZE.halfU && Math.abs(lb.u[1]) <= B12_ABACUS_SIZE.halfU).toBe(true)
      for (const f of frame) {
        const lf = local(f)
        const overlap = lf.u[0] < lb.u[1] - 1e-4 && lb.u[0] < lf.u[1] - 1e-4 && lf.v[0] < lb.v[1] - 1e-4 && lb.v[0] < lf.v[1] - 1e-4
        expect(overlap, `${f.name} × ${b.name}`).toBe(false)
      }
    }
    expect(B12_ABACUS_BEAD_ROWS).toHaveLength(3)
    // 틀 축은 직교 단위(강체) — 상자 감김(BOX_INDEX) 그대로 바깥을 향한다.
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
    for (const a of [u, v, w]) expect(dot(a, a)).toBeCloseTo(1, 3)
    expect(dot(u, v)).toBeCloseTo(0, 3); expect(dot(v, w)).toBeCloseTo(0, 3); expect(dot(u, w)).toBeCloseTo(0, 3)
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    expect(dot(cross, w)).toBeCloseTo(1, 3)
  })

  it('예고 자세(실제 GLB 몸): 알 면이 카메라 쪽으로 ~40° 기울고, 주판은 배 앞 · 턱 아래, 두 손 모두 얼굴을 가리지 않는다', async () => {
    const bytes = readFileSync(resolve(process.cwd(), 'src/assets/models/kenney_mini/mini_zombies_kenney.glb'))
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    loader.register(() => ({ name: 'test_stub_textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }))
    await MeshoptDecoder.ready
    const ab = new ArrayBuffer(bytes.byteLength)
    new Uint8Array(ab).set(bytes)
    const gltf = await new Promise((done, fail) => loader.parse(ab, '', done, fail))
    const built = buildMiniBoss(readMiniZombieScene(gltf.scene), 'B12', null)
    const visual = getMiniBossVisual('B12')
    const P = MINI_BOSS_POSES.B12.abacusChest
    const by = Object.fromEntries(built.parts.map((p) => [p.key, p]))
    // MiniBossModel과 같은 나무: 루트(fit) → 몸통(피벗, x 자세) → 팔(피벗, x·z 자세 — MiniBossMesh는 y를 쓰지 않는다)·머리.
    const root = new THREE.Group(); root.scale.setScalar(visual.fit); root.position.y = visual.legacyFootY - visual.fit * built.footY
    const mk = (key, parent, x, z) => { const g = new THREE.Group(); g.position.fromArray(by[key].pivot); g.rotation.set(x, 0, z); parent.add(g); return g }
    const torso = mk('torso', root, P.torso[0], 0)
    const armL = mk('armL', torso, P.armL[0], P.armL[2])
    const armR = mk('armR', torso, P.armR[0], P.armR[2])
    const head = mk('head', torso, 0, 0)
    root.updateMatrixWorld(true)
    const box = (part, group) => new THREE.Box3().setFromBufferAttribute(by[part].geometry.attributes.position).applyMatrix4(group.matrixWorld)
    const headBox = box('head', head)
    const torsoBox = box('torso', torso)
    // 게임 카메라: 높이 17 · 뒤 17(45°). 보스가 카메라 쪽(+z)을 볼 때 화면 세로 = (y − z)/√2.
    const cam = new THREE.Vector3(0, 1, 1).normalize()
    const screenY = (p) => (p.y - p.z) / Math.SQRT2
    const chin = screenY(new THREE.Vector3(0, headBox.min.y, headBox.max.z))
    const normal = new THREE.Vector3(...B12_ABACUS_FRAME.w).transformDirection(armL.matrixWorld)
    expect(Math.acos(normal.y) * 180 / Math.PI).toBeCloseTo(40, 0) // 위에서 40° 기움
    expect(normal.z).toBeGreaterThan(0.6) // 카메라(앞) 쪽으로
    expect(Math.acos(normal.dot(cam)) * 180 / Math.PI).toBeLessThan(10)
    const pts = []
    for (const p of MARKET_BOSS_PROPS.B12.props) if (p.part === 'armL' && (p.name.startsWith('abacus') || p.name.startsWith('bead'))) {
      for (let i = 0; i < p.position.length; i += 3) pts.push(new THREE.Vector3(p.position[i], p.position[i + 1], p.position[i + 2]).applyMatrix4(armL.matrixWorld))
    }
    const abacus = new THREE.Box3().setFromPoints(pts)
    expect(abacus.min.z).toBeGreaterThanOrEqual(torsoBox.max.z) // 배 앞(몸통 안으로 파고들지 않는다)
    expect(Math.abs((abacus.min.x + abacus.max.x) / 2)).toBeLessThan(0.2) // 가운데
    expect(Math.max(...pts.map(screenY))).toBeLessThan(chin) // 턱 아래 — 얼굴이 다 보인다
    // 오른팔 앞부분(얼굴 앞 가로 범위)도 턱 아래에 머문다(예전 오른손이 입 앞을 가렸다).
    const pr = by.armR.geometry.attributes.position
    const v = new THREE.Vector3()
    let top = -Infinity
    for (let i = 0; i < pr.count; i += 1) { v.fromBufferAttribute(pr, i).applyMatrix4(armR.matrixWorld); if (Math.abs(v.x) < 0.45 && v.z > 0.3) top = Math.max(top, screenY(v)) }
    expect(top).toBeLessThan(chin)
  })
})

describe('공통: 풀 상한 · 외곽선 · 셰이더 · Math.random', () => {
  it('풀은 마운트 때 고정 크기로 만들고, 공격 3개가 겹쳐도 슬롯 2개만 쓴다', () => {
    const { runtime, state } = stage('stage7')
    const m = state.meshes
    expect([m.paper.count, m.stripe.count, m.pen.count, m.penOutline.count, m.ink.count]).toEqual([48, 48, 2, 2, 20])
    expect(m.ring).toBeUndefined() // 연필 O 고리는 바닥 글자 O와 겹쳐 지웠다(2026-12-13 QA)
    const snaps = [flyerSnapshot({ attackId: 'a', elapsedMs: 800 }), flyerSnapshot({ attackId: 'b', elapsedMs: 800 }), flyerSnapshot({ attackId: 'c', elapsedMs: 800 })]
    frame(runtime, snaps)
    expect(state.slots.slots.map((sl) => sl.attackId).sort()).toEqual(['a', 'b'])
    expect(m.paper.count).toBe(48)
    resetBossProps(runtime)
    expect(m.paper.visible).toBe(false)
    disposeBossProps(runtime)
    const s8 = stage('stage8')
    expect(s8.state.snaps.count).toBe(28)
    disposeBossProps(s8.runtime)
  })

  it('외곽선은 펜만(1.08 BackSide 헐) — 전단지·잉크·딱에는 없다. 모두 불투명이고 마운트 뒤 재질·인스턴스 색 구성이 바뀌지 않는다', () => {
    const { runtime, state, parent } = stage('stage7')
    const meshesOf = (root) => { const out = []; root.traverse((n) => { if (n.isInstancedMesh) out.push(n) }); return out }
    const before = meshesOf(parent).map((n) => [n.name, n.material.uuid, Boolean(n.instanceColor), n.material.transparent])
    expect(before.map((r) => r[0]).sort()).toEqual(['b11-leaflet-paper', 'b11-leaflet-stripe', 'b11-red-ink-x', 'b11-red-pen', 'b11-red-pen-outline'])
    for (const n of meshesOf(parent)) {
      expect(n.frustumCulled).toBe(false)
      expect(n.userData.studioNonTunable).toBe(true)
      if (n.name === 'b11-red-pen-outline') { expect(n.material.side).toBe(THREE.BackSide); expect(n.material.opacity).toBe(1) } else expect(n.material.transparent).toBe(false)
    }
    expect(state.meshes.stripe.instanceColor).toBeTruthy()
    const s1 = flyerSnapshot(); const s2 = gridSnapshot()
    for (let t = 0; t < 2700; t += 50) { s1.elapsedMs = t; s2.elapsedMs = t; frame(runtime, [s1, s2]) }
    expect(meshesOf(parent).map((n) => [n.name, n.material.uuid, Boolean(n.instanceColor), n.material.transparent])).toEqual(before)
    disposeBossProps(runtime)
    const s8 = stage('stage8')
    expect(s8.state.snaps.material.transparent).toBe(false)
    expect(meshesOf(s8.parent).map((n) => n.name)).toEqual(['b12-abacus-snap'])
    disposeBossProps(s8.runtime)
  })

  it('프레임 경로(update·endFrame·layout)에 할당 없음 · Math.random 없음 · 규칙/텔레그래프 파일 가져오기 없음', () => {
    const b11 = read('./B11.js'); const b12 = read('./B12.js')
    for (const src of [b11, b12, read('../../../lib/villageBossProps.js'), read('../../../lib/marketBossProps.js')]) expect(src).not.toMatch(/Math\.random\s*\(/)
    const frameCode = [
      b11.slice(b11.indexOf('function hideFlyers'), b11.indexOf('/** 판 재시작')),
      b12.slice(b12.indexOf('export function updateB12Props'), b12.indexOf('/** 판 재시작')),
    ]
    for (const code of frameCode) {
      expect(code.length).toBeGreaterThan(500)
      expect(code).not.toMatch(/new\s+[A-Z]|\.map\(|\.filter\(|\.slice\(|\.concat\(|\[\s*\.\.\.|\{\s*\.\.\./)
    }
    for (const src of [b11, b12]) expect(src).not.toMatch(/import[^\n]*(expansionTelegraphs|bossSpecialTelegraphs|enemyProjectilePool|stageObjectColliders)/)
  })

  it('모듈은 각자 보스가 나오는 스테이지에만 붙는다(보스 타입으로만 고른다 — 모듈에 스테이지 id가 없다)', () => {
    expect(B11_BOSS_PROPS).not.toHaveProperty('stageId')
    expect(B12_BOSS_PROPS).not.toHaveProperty('stageId')
    expect(bossPropModulesForStage('stage7')).toEqual([B11_BOSS_PROPS])
    expect(bossPropModulesForStage('stage8')).toEqual([B12_BOSS_PROPS])
  })
})
