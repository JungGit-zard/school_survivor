// B10 교감(S5) 공격 소품 — plan_v2 W3 (W:/ezs-work/wf1212/out/bossprops/plan_v2.md).
//
// 결재 라인(b10_p1): 도장마다 자기 타격(s.hits[k].strikeAtMs = 1000/1250/1500/1750ms) 150ms 전부터 거대 도장(나무 손잡이 + 받침 + 빨간 인주면,
//   면 반지름 0.82u ≤ 판정 1.0u, 외곽선 1.08)이 내려와 타격 시각에 정확히 땅에 닿고(쿵 — 90ms 눌림), 250ms 동안 올라가 사라진다.
//   그 전(예고 내내)은 원 안 그림자만(반지름 ≤ 0.54u = 원 넓이 29% — 빨간 채움 70% 이상 보임). 찍힌 순간 인주 방울 6개가 테두리로 튀어
//   300ms 안에 작아져 사라진다(외곽선 없음, 반지름 0.99u 안). 바닥 「결재」 잉크 자국·채움은 bossSpecialTelegraphs가 그대로 그린다.
// 결재판 휘두르기(b10_p2): 예고 끝 150ms(850~1000ms = s.windupMs − 150 ~ s.windupMs) 동안 보스 중심 반지름 3.2u(s.rangeUnits),
//   ±60°(s.angleDeg / 2) 쓸기 자국(서류색 띠 + 안쪽 가는 줄, 외곽선 없음)이 결재판 쪽(+60°)에서 −60°로 그려져 1000ms에 다 그려진다.
//   active(250ms) 동안 꼬리부터 걷힌다. 서류 8장이 쓸기를 따라 850~1000ms에 날아올라 반지름 ≤ 2.9u 안에 떨어지고, recovery 끝 250ms에 줄어 사라진다.
//   2026-12-13 QA: 서류가 보스 중심 0.6u · 높이 1.0u(+0.6 포물선)에서 나와 타격 프레임 ~100ms 동안 얼굴 앞에 뭉쳤다 →
//   결재판 끝(보스 중심 1.05u, 머리 발자국 밖) · 낮은 높이(0.5u)에서 나와 바깥으로만 낮게(+0.2u) 날아간다 — 머리(높이 ≈ 0.95u 위)를 지나지 않는다.
// 시각은 전부 스냅샷 값(elapsedMs·hits·windupMs·activeMs·recoveryMs)에서만 읽는다(별도 타이머 없음 — 일시정지·레벨업 때 같이 멈춘다).
// 규칙 파일(lib/stage5ViceBoss.js·lib/bossSpecials.js)은 읽기만 한다. 충돌·판정·투사체 풀과 무관하다.
import * as THREE from 'three'
import { registerBossPropModule } from './bossPropRegistry.js'
import { registerPrewarm } from '../../../lib/runtimePrewarm.js'
import { createSchoolBossPropPrewarmStubs } from './schoolBossPropKit.js'
import { AUTHORED_ATTACK_BOSSES } from '../../../lib/stage5ViceBoss.js'
import { acquireAttackSlot, createAttackSlots, releaseStaleAttackSlots, resetAttackSlots } from './attackSlots.js'
import {
  PROP_OUTLINE_SCALE, clamp01, smooth01, clearPropPool, createPropFlatMaterial, createPropGroup, createPropOutlineMaterial, createPropPool,
  createPropShadowMaterial, createPropToonMaterial, disposePropGroup, flushPropPool, hash01, hashAttackId, mergePaintedParts, paintGeometry, takeInstance,
} from './schoolBossPropKit.js'

export const B10_PROP_PATTERN_IDS = Object.freeze(['b10_p1', 'b10_p2'])
// 동시에 그릴 공격 수 상한(격노 거울 스냅샷 포함).
const ATTACK_CAPACITY = 2
const STAMP_RULE = AUTHORED_ATTACK_BOSSES.B10.patterns.find((p) => p.id === 'b10_p1')
const SWEEP_RULE = AUTHORED_ATTACK_BOSSES.B10.patterns.find((p) => p.id === 'b10_p2')

export const B10_PROP_SPEC = Object.freeze({
  stamp: Object.freeze({
    dropLeadMs: 150,            // 타격 150ms 전부터만 보인다(공통 규칙 5)
    dropHeightUnits: 2.6,
    squashMs: 90,
    liftMs: 250,
    faceRadiusUnits: 0.82,      // 빨간 인주면(≤ STAMP_RULE.stampRadiusUnits 1.0)
    footprintRadiusUnits: 0.86, // 나무 받침(가장 넓은 둘레)
    heightUnits: 1.37,
    floorY: 0.045,              // 바닥 채움(y 0.035) 바로 위
    shadowMaxRadiusUnits: 0.54, // 원 넓이 29%(≤ 30%)
    shadowOpacity: 0.32,
    splatMs: 300,
    splatCount: 6,
    splatReachUnits: 0.92,
    splatRadiusUnits: 0.07,
    maxStamps: ATTACK_CAPACITY * STAMP_RULE.stampCount,
  }),
  sweep: Object.freeze({
    leadMs: 150,                // 850~1000ms
    radiusUnits: SWEEP_RULE.rangeUnits,
    halfAngleRad: (SWEEP_RULE.angleDeg / 2) * (Math.PI / 180),
    bandWidthUnits: 0.4,
    streakRadiusRatio: 0.6,
    streakWidthUnits: 0.14,
    segments: 24,
    y: 0.07,
    paperCount: 8,
    paperFlightMs: 550,
    paperShrinkMs: 250,
    paperMinRadiusUnits: 1.3,
    paperMaxRadiusUnits: 2.9,
    paperHandRadiusUnits: 1.05,  // 결재판 끝(휘두르는 팔 + 판) — 머리 발자국(반지름 ≈ 0.4u) + 종이 반대각선(0.25u) 밖
    paperHandHeightUnits: 0.5,   // 결재판 높이(허리) — 머리 아래끝(≈ 0.95u)보다 낮다
    paperArcUnits: 0.2,          // 낮은 포물선(최고 ≈ 0.6u)
    paperFloorY: 0.06,
    paperSize: Object.freeze([0.3, 0.4]),
    maxPapers: ATTACK_CAPACITY * 8,
  }),
})
const ST = B10_PROP_SPEC.stamp
const SW = B10_PROP_SPEC.sweep
const STAMP_CENTER_Y = ST.heightUnits / 2
const STAMP_COLORS = Object.freeze({ ink: '#c81e32', base: '#6b3f22', neck: '#a8703e', knob: '#c48a50' })
const PAPER_COLOR = '#f4f1e8'
const SWEEP_COLOR = '#e9e2cf'
const SHADOW_COLOR = '#1a0c05'
const INK_COLOR = STAMP_COLORS.ink

/** 거대 도장(중심 원점, Y 위): 인주면 · 받침 · 목 · 손잡이. 높이 ST.heightUnits. */
export function buildB10StampGeometry() {
  const face = paintGeometry(new THREE.CylinderGeometry(ST.faceRadiusUnits, ST.faceRadiusUnits, 0.08, 24).translate(0, 0.04, 0), STAMP_COLORS.ink)
  const base = paintGeometry(new THREE.CylinderGeometry(ST.footprintRadiusUnits, ST.footprintRadiusUnits, 0.26, 24).translate(0, 0.21, 0), STAMP_COLORS.base)
  const neck = paintGeometry(new THREE.CylinderGeometry(0.2, 0.3, 0.45, 14).translate(0, 0.565, 0), STAMP_COLORS.neck)
  const knob = paintGeometry(new THREE.SphereGeometry(0.32, 16, 12).translate(0, 1.05, 0), STAMP_COLORS.knob)
  return mergePaintedParts([face, base, neck, knob]).translate(0, -STAMP_CENTER_Y, 0)
}

/**
 * 쓸기 자국: 부채꼴 바깥 띠(R − 0.4 ~ R) + 안쪽 가는 줄. 로컬 +Z = 공격 방향, φ = atan2(x, z) ∈ [−half, +half].
 * 세그먼트 i의 삼각형은 인덱스 [i·12, i·12 + 12) — setDrawRange로 일부 호만 그린다.
 */
export function buildB10SweepGeometry(radius = SW.radiusUnits, half = SW.halfAngleRad, segments = SW.segments) {
  const rings = [[radius - SW.bandWidthUnits, radius], [radius * SW.streakRadiusRatio - SW.streakWidthUnits / 2, radius * SW.streakRadiusRatio + SW.streakWidthUnits / 2]]
  const pos = new Float32Array((segments + 1) * 4 * 3)
  for (let i = 0; i <= segments; i += 1) {
    const phi = -half + (2 * half * i) / segments
    const sx = Math.sin(phi), cz = Math.cos(phi)
    for (let r = 0; r < 4; r += 1) {
      const rad = rings[r >> 1][r & 1]
      const o = (i * 4 + r) * 3
      pos[o] = sx * rad; pos[o + 1] = 0; pos[o + 2] = cz * rad
    }
  }
  const index = []
  for (let i = 0; i < segments; i += 1) {
    for (let band = 0; band < 2; band += 1) {
      const a = i * 4 + band * 2, b = a + 1, c = a + 4, d = a + 5
      index.push(a, c, b, b, c, d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(index)
  return g
}
/** 쓸기 자국이 부채꼴 판정 넓이에서 덮는 비율(빨간 채움 70% 이상 보이게 ≤ 0.3). */
export function b10SweepCoverage(radius = SW.radiusUnits) {
  const inner = radius * SW.streakRadiusRatio
  const outerBand = radius * radius - (radius - SW.bandWidthUnits) ** 2
  const streak = (inner + SW.streakWidthUnits / 2) ** 2 - (inner - SW.streakWidthUnits / 2) ** 2
  return (outerBand + streak) / (radius * radius)
}

// ── 시각 곡선(순수 함수 — 테스트가 규칙 시각에 고정한다) ─────────────────────────────────────────────
/** 도장 높이(땅 위 u, 안 보이면 −1)와 세로 눌림. strike = 그 도장의 규칙 타격 시각. out을 채운다. */
export function b10StampPose(t, strike, out = { height: -1, squashY: 1 }) {
  out.height = -1; out.squashY = 1
  if (t < strike - ST.dropLeadMs || t >= strike + ST.squashMs + ST.liftMs) return out
  if (t < strike) { const u = (t - (strike - ST.dropLeadMs)) / ST.dropLeadMs; out.height = ST.dropHeightUnits * (1 - u * u) }
  else if (t < strike + ST.squashMs) { out.height = 0; out.squashY = 1 - 0.18 * Math.sin(Math.PI * ((t - strike) / ST.squashMs)) }
  else out.height = ST.dropHeightUnits * smooth01((t - strike - ST.squashMs) / ST.liftMs)
  return out
}
/** 그림자 반지름(0 = 안 그림). 예고 시작부터 도장이 다 올라갈 때까지. */
export function b10StampShadowRadius(t, strike, height) {
  if (t < 0 || t >= strike + ST.squashMs + ST.liftMs) return 0
  if (height < 0) return ST.shadowMaxRadiusUnits * (0.45 + 0.25 * clamp01(t / Math.max(1, strike - ST.dropLeadMs)))
  return ST.shadowMaxRadiusUnits * (0.7 + 0.3 * (1 - height / ST.dropHeightUnits))
}
/** 쓸기 자국 세그먼트 구간 [from, to). windupMs에 [0, N) 완성, active 동안 +쪽 꼬리부터 걷힌다. */
export function b10SweepRange(t, windupMs, activeMs, out = { from: 0, to: 0 }, n = SW.segments) {
  out.from = 0; out.to = 0
  const start = windupMs - SW.leadMs
  if (t >= start && t < windupMs) { out.from = n - Math.ceil(n * clamp01((t - start) / SW.leadMs)); out.to = n }
  else if (t >= windupMs && t < windupMs + activeMs) { out.from = 0; out.to = n - Math.floor(n * clamp01((t - windupMs) / activeMs)) }
  return out
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()
const _up = new THREE.Vector3(0, 1, 0)
const _pose = { height: -1, squashY: 1 }
const _range = { from: 0, to: 0 }

function hideSweep(state, slot) {
  const sweep = state.sweeps[slot.index]
  if (sweep.mesh.visible) { sweep.mesh.visible = false; sweep.mesh.count = 0 }
}

/** 스테이지 진입(레이어 마운트) 때 한 번. parent = 레이어 그룹. 풀·지오메트리·재질을 여기서 다 만든다. */
export function createB10Props(parent) {
  const group = createPropGroup(parent, 'b10-boss-props')
  const stampGeo = buildB10StampGeometry()
  const shadowGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2)
  const splatGeo = new THREE.IcosahedronGeometry(ST.splatRadiusUnits, 1).scale(1, 0.4, 1)
  const paperGeo = new THREE.PlaneGeometry(SW.paperSize[0], SW.paperSize[1]).rotateX(-Math.PI / 2)
  const sweepGeos = Array.from({ length: ATTACK_CAPACITY }, () => buildB10SweepGeometry())
  const toon = createPropToonMaterial()
  const outline = createPropOutlineMaterial()
  const shadowMat = createPropShadowMaterial(SHADOW_COLOR, ST.shadowOpacity)
  const inkMat = createPropFlatMaterial(INK_COLOR)
  const paperMat = createPropFlatMaterial(PAPER_COLOR)
  const sweepMat = createPropFlatMaterial(SWEEP_COLOR)
  const pools = {
    shadows: createPropPool(shadowGeo, shadowMat, ST.maxStamps, 'b10-stamp-shadows', 5),
    stampOutlines: createPropPool(stampGeo, outline, ST.maxStamps, 'b10-stamp-outlines', 8),
    stamps: createPropPool(stampGeo, toon, ST.maxStamps, 'b10-stamps', 9),
    splats: createPropPool(splatGeo, inkMat, ST.maxStamps * ST.splatCount, 'b10-stamp-ink-splats', 7),
    papers: createPropPool(paperGeo, paperMat, SW.maxPapers, 'b10-ledger-papers', 7),
  }
  const sweeps = sweepGeos.map((g, i) => createPropPool(g, sweepMat, 1, `b10-ledger-sweep-${i}`, 6))
  for (const p of Object.values(pools)) group.add(p.mesh)
  for (const p of sweeps) group.add(p.mesh)
  const state = {
    group,
    pools,
    poolList: Object.values(pools),
    sweeps,
    geometries: [stampGeo, shadowGeo, splatGeo, paperGeo, ...sweepGeos],
    materials: [toon, outline, shadowMat, inkMat, paperMat, sweepMat],
    slots: createAttackSlots(ATTACK_CAPACITY, (index) => ({ index, seed: 0 })),
    hideSlot: null,
  }
  // 슬롯 해제 콜백은 마운트 때 한 번만 만든다(프레임마다 클로저를 만들지 않는다).
  state.hideSlot = (slot) => hideSweep(state, slot)
  return state
}

function drawStampLine(state, s, t, seed) {
  const hits = s.hits
  const offsets = s.diskOffsetsUnits
  if (!Array.isArray(hits) || !Array.isArray(offsets)) return
  const { shadows, stamps, stampOutlines, splats } = state.pools
  const ox = s.originXZ[0], oz = s.originXZ[1]
  const n = Math.min(hits.length, offsets.length)
  for (let k = 0; k < n; k += 1) {
    const strike = hits[k].strikeAtMs
    if (!Number.isFinite(strike)) continue
    const x = ox + offsets[k][0], z = oz + offsets[k][1]
    const pose = b10StampPose(t, strike, _pose)
    const r = b10StampShadowRadius(t, strike, pose.height)
    if (r > 0) {
      const i = takeInstance(shadows)
      if (i >= 0) shadows.mesh.setMatrixAt(i, _m.compose(_p.set(x, 0.05, z), _q.identity(), _s.set(r, 1, r)))
    }
    if (pose.height >= 0) {
      const i = takeInstance(stamps)
      const j = takeInstance(stampOutlines)
      _p.set(x, ST.floorY + pose.height + STAMP_CENTER_Y * pose.squashY, z)
      _q.setFromAxisAngle(_up, s.yaw ?? 0)
      if (i >= 0) stamps.mesh.setMatrixAt(i, _m.compose(_p, _q, _s.set(1, pose.squashY, 1)))
      if (j >= 0) stampOutlines.mesh.setMatrixAt(j, _m.compose(_p, _q, _s.set(PROP_OUTLINE_SCALE, pose.squashY * PROP_OUTLINE_SCALE, PROP_OUTLINE_SCALE)))
    }
    if (t >= strike && t < strike + ST.splatMs) {
      const q = (t - strike) / ST.splatMs
      const size = 1 - smooth01(q)
      const reach = ST.faceRadiusUnits + (ST.splatReachUnits - ST.faceRadiusUnits) * smooth01(q * 1.6)
      for (let d = 0; d < ST.splatCount; d += 1) {
        const i = takeInstance(splats)
        if (i < 0) break
        const a = (d / ST.splatCount) * Math.PI * 2 + (hash01(seed, k * 8 + d) - 0.5) * 0.35
        splats.mesh.setMatrixAt(i, _m.compose(_p.set(x + Math.sin(a) * reach, 0.06, z + Math.cos(a) * reach), _q.identity(), _s.set(size, size, size)))
      }
    }
  }
}

function drawLedgerSweep(state, slot, s, t, seed) {
  const W = s.windupMs
  const A = s.activeMs ?? 0
  if (!Number.isFinite(W)) { hideSweep(state, slot); return }
  const dir = s.directionXZ
  const yaw = dir ? Math.atan2(dir[0], dir[1]) : (s.yaw ?? 0)
  const ox = s.originXZ[0], oz = s.originXZ[1]
  const k = Number.isFinite(s.rangeUnits) && s.rangeUnits > 0 ? s.rangeUnits / SW.radiusUnits : 1
  const range = b10SweepRange(t, W, A, _range)
  const sweep = state.sweeps[slot.index]
  if (range.to > range.from) {
    sweep.mesh.geometry.setDrawRange(range.from * 12, (range.to - range.from) * 12)
    sweep.mesh.setMatrixAt(0, _m.compose(_p.set(ox, SW.y, oz), _q.setFromAxisAngle(_up, yaw), _s.set(k, 1, k)))
    sweep.mesh.instanceMatrix.needsUpdate = true
    sweep.mesh.count = 1
    sweep.mesh.visible = true
  } else hideSweep(state, slot)
  // 서류 8장: 쓸기를 따라(+half → −half) 850~1000ms에 하나씩 날아 반지름 ≤ 2.9u에 내려앉는다. recovery 끝 250ms에 줄어 사라진다.
  const papers = state.pools.papers
  const half = SW.halfAngleRad
  const end = W + A + (s.recoveryMs ?? 0)
  const shrink = 1 - smooth01((t - (end - SW.paperShrinkMs)) / SW.paperShrinkMs)
  for (let i = 0; i < SW.paperCount; i += 1) {
    const launch = W - SW.leadMs + ((i + 0.5) / SW.paperCount) * SW.leadMs
    if (t < launch || shrink <= 0) continue
    const slotIndex = takeInstance(papers)
    if (slotIndex < 0) break
    const h1 = hash01(seed, i), h2 = hash01(seed, i + 16), h3 = hash01(seed, i + 32)
    const phi = Math.max(-half, Math.min(half, half - ((i + 0.5) / SW.paperCount) * 2 * half + (h1 - 0.5) * 0.2)) + yaw
    const dist = (SW.paperMinRadiusUnits + (SW.paperMaxRadiusUnits - SW.paperMinRadiusUnits) * h2) * k
    const v = clamp01((t - launch) / SW.paperFlightMs)
    const ease = 1 - (1 - v) * (1 - v)
    const along = SW.paperHandRadiusUnits + (dist - SW.paperHandRadiusUnits) * ease
    const y = SW.paperHandHeightUnits + (SW.paperFloorY - SW.paperHandHeightUnits) * v + SW.paperArcUnits * Math.sin(Math.PI * v)
    const tumble = (1 - v) * (2.5 + 3 * h3)
    _e.set(Math.sin(tumble * 3.1) * tumble * 0.35, phi + h3 * 2, Math.cos(tumble * 2.3) * tumble * 0.3)
    const size = Math.max(0.0001, shrink)
    papers.mesh.setMatrixAt(slotIndex, _m.compose(_p.set(ox + Math.sin(phi) * along, y, oz + Math.cos(phi) * along), _q.setFromEuler(_e), _s.set(size, size, size)))
  }
}

/** 살아 있는 스냅샷 하나(patternId가 위 목록). 같은 attackId면 windup→active→recovery 내내 같은 슬롯이다. */
export function updateB10Props(state, snapshot, frame) {
  const id = snapshot.attackId ?? snapshot.key
  const slot = acquireAttackSlot(state.slots, id, frame)
  if (!slot) return
  if (slot.fresh) slot.seed = hashAttackId(id)
  const t = snapshot.elapsedMs
  if (!Number.isFinite(t) || !Array.isArray(snapshot.originXZ)) { hideSweep(state, slot); return }
  if (snapshot.patternId === 'b10_p2') { drawLedgerSweep(state, slot, snapshot, t, slot.seed); return }
  hideSweep(state, slot)
  if (snapshot.patternId === 'b10_p1') drawStampLine(state, snapshot, t, slot.seed)
}

/** 프레임 끝: 이번 프레임에 채운 만큼만 그리고, 안 보인 공격(스냅샷이 맵에서 빠짐)의 쓸기 자국을 숨긴다. */
export function endB10PropsFrame(state, frame) {
  releaseStaleAttackSlots(state.slots, frame, state.hideSlot)
  for (let i = 0; i < state.poolList.length; i += 1) flushPropPool(state.poolList[i])
}

/** 판 재시작(resetKey): 전부 숨긴다. GPU 버퍼는 그대로. */
export function resetB10Props(state) {
  resetAttackSlots(state.slots, state.hideSlot)
  for (const p of state.poolList) clearPropPool(p)
  for (const p of state.sweeps) clearPropPool(p)
}

/** 레이어 언마운트(스테이지 끝) 때만. */
export function disposeB10Props(state) {
  disposePropGroup(state.group, state.geometries, state.materials, [...state.poolList, ...state.sweeps])
}

export const B10_BOSS_PROPS = Object.freeze({
  bossType: 'B10',
  patternIds: B10_PROP_PATTERN_IDS,
  create: createB10Props,
  update: updateB10Props,
  endFrame: endB10PropsFrame,
  reset: resetB10Props,
  dispose: disposeB10Props,
})
// 보스 타입으로만 붙는다(스테이지 id 없음): ExpansionBossPropLayer가 스테이지 데이터의 보스로 고른다.
registerBossPropModule(B10_BOSS_PROPS)

// 진입 예열(lib/runtimePrewarm.js): 소품 재질 4종(툰·외곽선·평면·그림자 × InstancedMesh)은 보스 공격 때 처음 그려진다.
// B10가 나오는 스테이지(데이터 보스 목록)면 같은 재질 설정의 숨긴 스텁을 진입 때 붙인다.
registerPrewarm({
  key: 'school-boss-props:B10',
  when: { bosses: [B10_BOSS_PROPS.bossType] },
  create: () => { const stubs = createSchoolBossPropPrewarmStubs(); return { object: stubs.group, dispose: stubs.dispose } },
  source: 'components/expansion/bossProps/B10.js',
})
