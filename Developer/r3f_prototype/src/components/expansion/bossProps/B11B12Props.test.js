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

  it('실제 소품: X 칸마다 두 획(피해 칸 = cellOffsetsUnits)이 타격 전에 다 그어지고, 펜은 타격 순간 사라지며, 외곽선은 1.08', () => {
    const { runtime, state } = stage('stage7')
    const px = -4; const pz = 6
    const s = gridSnapshot({ px, pz })
    const { ink, pen, penOutline, ring } = state.meshes
    const strike = s.hits[0].strikeAtMs
    const run = (t) => { s.elapsedMs = t; s.phase = phaseAt(s, t); frame(runtime, [s]) }
    let sawPen = false
    for (let t = 0; t < strike; t += 8) {
      run(t)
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
    // 타격 직전: 모든 X 칸 두 획이 다 그어져 있다(길이 = X 무늬 대각선), 획 시작점 = 칸 가운데 ± 0.351u.
    run(strike - 1)
    s.cellOffsetsUnits.forEach(([dx, dz], k) => {
      for (let stroke = 0; stroke < 2; stroke += 1) {
        const it = instanceAt(ink, k * 2 + stroke)
        expect(it.hidden).toBe(false)
        expect(it.s.z).toBeCloseTo(B11_PEN_STROKE_LENGTH, 6)
        expect(Math.abs(it.p.x - (px + dx))).toBeCloseTo(B11_PEN.inkHalfUnits, 6)
        expect(Math.abs(it.p.z - (pz + dz))).toBeCloseTo(B11_PEN.inkHalfUnits, 6)
      }
    })
    // 안전 칸 = 9 − X 칸, 전부 O.
    const safe = 9 - s.gridXCells.length
    for (let j = 0; j < safe; j += 1) expect(instanceAt(ring, j).hidden).toBe(false)
    for (let j = safe; j < B11_PEN.maxSafeCells; j += 1) expect(instanceAt(ring, j).hidden).toBe(true)
    const safeCells = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !s.gridXCells.includes(i))
    safeCells.forEach((i, j) => {
      const [dx, dz] = testGridCellOffset(i, GRID.cellUnits)
      const it = instanceAt(ring, j)
      expect(it.p.x).toBeCloseTo(px + dx, 6)
      expect(it.p.z).toBeCloseTo(pz + dz, 6)
    })
    run(strike)
    expect(pen.visible).toBe(false)
    expect(ink.visible).toBe(true)
    run(strike + GRID.activeMs)
    expect(ink.visible).toBe(false)
    expect(ring.visible).toBe(false)
    disposeBossProps(runtime)
  })

  it('잉크 X는 칸을 조금만 가린다(획 폭 0.1u — 빨간 채움 70% 이상 보임), 펜 바닥 자리 ≤ 한 칸', () => {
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

  it('예고 자세 = 주판을 가슴 가운데 앞으로(abacusChest, warn과 같은 객체), 실행은 그대로 lean', () => {
    const P = MINI_BOSS_POSES.B12
    expect(B12_PATTERN_POSES.b12_p1.warn).toBe('abacusChest')
    expect(B12_PATTERN_POSES.b12_p2.warn).toBe('abacusChest')
    expect(P.abacusChest).toBe(P.warn)
    const visual = getMiniBossVisual('B12')
    expect(visual.poseFor('warn', 'b12_p1')).toBe(P.abacusChest)
    expect(visual.poseFor('charge', 'b12_p2')).toBe(P.lean)
    expect(visual.poseFor('warn', 'b12_shutter')).toBe(P.shutterPull)
    expect(P.abacusChest).toEqual({ armL: [0, -1.6, 1.1], armR: [-1.45, 0, 0.75], torso: [-0.06, 0, 0] })
    expect(MINI_BOSS_POSE_PROPS.B12).toEqual([])
  })
})

describe('공통: 풀 상한 · 외곽선 · 셰이더 · Math.random', () => {
  it('풀은 마운트 때 고정 크기로 만들고, 공격 3개가 겹쳐도 슬롯 2개만 쓴다', () => {
    const { runtime, state } = stage('stage7')
    const m = state.meshes
    expect([m.paper.count, m.stripe.count, m.pen.count, m.penOutline.count, m.ink.count, m.ring.count]).toEqual([48, 48, 2, 2, 20, 18])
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

  it('외곽선은 펜만(1.08 BackSide 헐) — 전단지·잉크·O·딱에는 없다. 모두 불투명이고 마운트 뒤 재질·인스턴스 색 구성이 바뀌지 않는다', () => {
    const { runtime, state, parent } = stage('stage7')
    const meshesOf = (root) => { const out = []; root.traverse((n) => { if (n.isInstancedMesh) out.push(n) }); return out }
    const before = meshesOf(parent).map((n) => [n.name, n.material.uuid, Boolean(n.instanceColor), n.material.transparent])
    expect(before.map((r) => r[0]).sort()).toEqual(['b11-leaflet-paper', 'b11-leaflet-stripe', 'b11-pencil-o', 'b11-red-ink-x', 'b11-red-pen', 'b11-red-pen-outline'])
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

  it('모듈은 각자 스테이지에만 붙는다', () => {
    expect(B11_BOSS_PROPS.stageId).toBe('stage7')
    expect(B12_BOSS_PROPS.stageId).toBe('stage8')
    expect(bossPropModulesForStage('stage7')).toEqual([B11_BOSS_PROPS])
    expect(bossPropModulesForStage('stage8')).toEqual([B12_BOSS_PROPS])
  })
})
