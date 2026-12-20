// 2026-12-13 보스 공격 소품 W3(plan_v2): B10 교감(S5) · B05 교장(S6). 그림 시각 = 규칙 시각, 크기 ≤ 판정, 외곽선 규칙, 풀 상한, 랜덤 금지를 고정한다.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { AUTHORED_ATTACK_BOSSES } from '../../../lib/stage5ViceBoss.js'
import { EXPANSION_BOSSES } from '../../../lib/expansionContent.js'
import { applyBossSpecial, waveRingEmitMs, waveRingGapCenter, waveRingTravelMs } from '../../../lib/bossSpecials.js'
import { MINI_BOSS_POSE_PROPS, getMiniBossPoseProps, isMiniBossPosePropVisible } from '../../../lib/miniBossRoster.js'
import { MINI_PALETTE_SLOTS } from '../../../lib/miniZombieRoster.js'
import { bossPropModulesForStage, createBossPropRuntime, disposeBossProps, resetBossProps, syncBossProps } from '../ExpansionBossPropLayer.jsx'
import {
  B10_PROP_SPEC, b10StampPose, b10StampShadowRadius, b10SweepCoverage, b10SweepRange, buildB10StampGeometry, buildB10SweepGeometry,
} from './B10.js'
import { B05_PROP_SPEC, b05BubbleScale, b05CurrentVerse, b05RingNotePlacement, b05StaffScale } from './B05.js'
import { PROP_OUTLINE_SCALE, createSchoolBossPropPrewarmStubs, hash01 } from './schoolBossPropKit.js'
import { getRegisteredPrewarm, selectStagePrewarms } from '../../../lib/runtimePrewarm.js'
import { getStageRunProfile } from '../../../lib/stageRunProfile.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const STAMP = AUTHORED_ATTACK_BOSSES.B10.patterns.find((p) => p.id === 'b10_p1')
const SWEEP = AUTHORED_ATTACK_BOSSES.B10.patterns.find((p) => p.id === 'b10_p2')
const SPEECH = EXPANSION_BOSSES.B05.patterns.find((p) => p.id === 'b05_p1')
const CHANT = EXPANSION_BOSSES.B05.patterns.find((p) => p.id === 'b05_p2')
const BOSS = { x: 2, z: -1, playerX: 2.6, playerZ: 3 }

// 런타임(expansionAttackRuntime buildSnapshot + bossSpecials.applyBossSpecial)과 같은 모양의 스냅샷.
function snapshot(p, a = BOSS, id = 'boss:0') {
  const dx = a.playerX - a.x, dz = a.playerZ - a.z, len = Math.hypot(dx, dz)
  const s = {
    ...p, attackId: id, key: id.split(':')[0], patternId: p.id, originXZ: p.origin === 'player_snapshot' ? [a.playerX, a.playerZ] : [a.x, a.z],
    targetXZ: [a.playerX, a.playerZ], sourceXZ: [a.x, a.z], directionXZ: [dx / len, dz / len], yaw: Math.atan2(dx, dz), phase: 'windup', elapsedMs: 0,
  }
  if (p.special) applyBossSpecial(s, p, a, { enraged: false, castIndex: 0, attempt: 0, halfX: 40, halfZ: 40, stageId: 'stage5', obstacles: [] })
  return s
}
function at(s, t) {
  s.elapsedMs = t
  s.phase = t < s.windupMs ? 'windup' : t < s.windupMs + s.activeMs ? 'active' : 'recovery'
  return s
}
function stageRuntime(stageId) {
  const parent = new THREE.Group()
  const runtime = createBossPropRuntime(parent, bossPropModulesForStage(stageId))
  return { parent, runtime, state: runtime.entries[0].state }
}
function frame(runtime, ...snaps) {
  const events = new Map()
  for (const s of snaps) events.set(s.attackId, s)
  syncBossProps(runtime, events)
}
const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), mat = new THREE.Matrix4()
function instance(mesh, i) { mesh.getMatrixAt(i, mat); mat.decompose(pos, quat, scl); return { p: pos.clone(), s: scl.clone() } }

describe('B10 결재 라인 — giant stamps', () => {
  it('strikes come straight from the rule (1000/1250/1500/1750ms) and each stamp shows only from strike − 150ms, landing exactly at the strike', () => {
    const s = snapshot(STAMP)
    expect(s.hits.map((h) => h.strikeAtMs)).toEqual([0, 1, 2, 3].map((k) => STAMP.firstStrikeMs + k * STAMP.stampIntervalMs))
    expect(s.hits.map((h) => h.strikeAtMs)).toEqual([1000, 1250, 1500, 1750])
    const ST = B10_PROP_SPEC.stamp
    expect(ST.dropLeadMs).toBe(150)
    for (const h of s.hits) {
      const strike = h.strikeAtMs
      expect(b10StampPose(strike - 151, strike).height).toBe(-1)
      expect(b10StampPose(strike - 150, strike).height).toBeCloseTo(ST.dropHeightUnits, 6)
      expect(b10StampPose(strike - 1, strike).height).toBeGreaterThan(0)
      expect(b10StampPose(strike, strike).height).toBe(0)
      expect(b10StampPose(strike + ST.squashMs + ST.liftMs, strike).height).toBe(-1)
      // 그 전엔 그림자만.
      expect(b10StampShadowRadius(0, strike, -1)).toBeGreaterThan(0)
    }
  })

  it('draws through the layer: shadows only before 850ms, the first stamp on the floor at 1000ms with a 1.08 outline', () => {
    const { runtime, state } = stageRuntime('stage5')
    const s = snapshot(STAMP)
    frame(runtime, at(s, 849))
    expect(state.pools.stamps.mesh.count).toBe(0)
    expect(state.pools.stampOutlines.mesh.count).toBe(0)
    expect(state.pools.shadows.mesh.count).toBe(4)
    frame(runtime, at(s, 850))
    expect(state.pools.stamps.mesh.count).toBe(1)
    frame(runtime, at(s, 1000))
    const body = instance(state.pools.stamps.mesh, 0)
    const ST = B10_PROP_SPEC.stamp
    expect(body.p.y).toBeCloseTo(ST.floorY + ST.heightUnits / 2, 6)
    expect(body.p.x).toBeCloseTo(s.originXZ[0] + s.diskOffsetsUnits[0][0], 6)
    expect(body.p.z).toBeCloseTo(s.originXZ[1] + s.diskOffsetsUnits[0][1], 6)
    const hull = instance(state.pools.stampOutlines.mesh, 0)
    expect(hull.s.x).toBeCloseTo(PROP_OUTLINE_SCALE, 6)
    expect(PROP_OUTLINE_SCALE).toBe(1.08)
    expect(state.pools.splats.mesh.count).toBe(ST.splatCount)
    frame(runtime, at(s, 1300))
    // 1000ms 도장 방울은 300ms 안에 사라졌고(1000~1300), 지금은 1250ms 도장 방울만 남았다.
    expect(state.pools.splats.mesh.count).toBe(ST.splatCount)
    frame(runtime, at(s, 3000))
    expect(state.pools.stamps.mesh.count).toBe(0)
    expect(state.pools.shadows.mesh.count).toBe(0)
    disposeBossProps(runtime)
  })

  it('every drawn piece stays inside the 1.0u stamp disk (face ≤ 1.0, outline footprint ≤ 1.0, shadow ≤ 30% of the disk, ink drops ≤ 1.0)', () => {
    const ST = B10_PROP_SPEC.stamp
    const g = buildB10StampGeometry()
    g.computeBoundingBox()
    const reach = Math.max(-g.boundingBox.min.x, g.boundingBox.max.x, -g.boundingBox.min.z, g.boundingBox.max.z)
    expect(reach).toBeLessThanOrEqual(ST.footprintRadiusUnits + 1e-6)
    expect(ST.faceRadiusUnits).toBeLessThanOrEqual(STAMP.stampRadiusUnits)
    expect(reach * PROP_OUTLINE_SCALE).toBeLessThanOrEqual(STAMP.stampRadiusUnits)
    expect(g.boundingBox.max.y - g.boundingBox.min.y).toBeCloseTo(ST.heightUnits, 3)
    expect((ST.shadowMaxRadiusUnits / STAMP.stampRadiusUnits) ** 2).toBeLessThanOrEqual(0.3)
    for (let t = 0; t < 2200; t += 10) expect(b10StampShadowRadius(t, 1000, b10StampPose(t, 1000).height)).toBeLessThanOrEqual(ST.shadowMaxRadiusUnits + 1e-9)
    expect(ST.splatReachUnits + ST.splatRadiusUnits).toBeLessThanOrEqual(STAMP.stampRadiusUnits)
    expect(ST.maxStamps).toBe(2 * STAMP.stampCount)
    g.dispose()
  })
})

describe('B10 결재판 휘두르기 — sweep + 8 papers', () => {
  it('sweeps 850 → 1000ms (rule windup), fully drawn at the windup end, gone after the 250ms active window', () => {
    const s = snapshot(SWEEP)
    expect([s.windupMs, s.activeMs]).toEqual([1000, 250])
    const N = B10_PROP_SPEC.sweep.segments
    const r = (t) => { const o = b10SweepRange(t, s.windupMs, s.activeMs); return [o.from, o.to] }
    expect(r(849)).toEqual([0, 0])
    expect(r(850)[1] - r(850)[0]).toBe(0)
    expect(r(925)[0]).toBeGreaterThan(0)
    expect(r(925)[1]).toBe(N)                               // 결재판 쪽(+60°)에서 시작
    expect(r(999)[1] - r(999)[0]).toBeLessThanOrEqual(N)
    expect(r(1000)).toEqual([0, N])                          // 1000ms에 다 그려짐
    expect(r(1000 + 250)).toEqual([0, 0])
  })

  it('sweep geometry = radius 3.2u, ±60°, covers ≤ 30% of the sector (red fill ≥ 70% visible)', () => {
    expect(B10_PROP_SPEC.sweep.radiusUnits).toBe(SWEEP.rangeUnits)
    expect(B10_PROP_SPEC.sweep.halfAngleRad).toBeCloseTo((SWEEP.angleDeg / 2) * Math.PI / 180, 9)
    const g = buildB10SweepGeometry()
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), z = p.getZ(i)
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(SWEEP.rangeUnits + 1e-6)
      expect(Math.abs(Math.atan2(x, z))).toBeLessThanOrEqual(B10_PROP_SPEC.sweep.halfAngleRad + 1e-6)
    }
    expect(g.index.count).toBe(B10_PROP_SPEC.sweep.segments * 12)
    expect(b10SweepCoverage()).toBeLessThanOrEqual(0.3)
    g.dispose()
  })

  it('papers launch with the sweep, land inside the 3.2u sector and never exceed the pool cap', () => {
    const { runtime, state } = stageRuntime('stage5')
    const s = snapshot(SWEEP)
    frame(runtime, at(s, 849))
    expect(state.pools.papers.mesh.count).toBe(0)
    expect(state.sweeps[0].mesh.visible || state.sweeps[1].mesh.visible).toBe(false)
    frame(runtime, at(s, 1000))
    expect(state.pools.papers.mesh.count).toBe(B10_PROP_SPEC.sweep.paperCount)
    expect(state.sweeps.some((m) => m.mesh.visible)).toBe(true)
    for (let t = 1000; t < s.windupMs + s.activeMs + s.recoveryMs; t += 50) {
      frame(runtime, at(s, t))
      for (let i = 0; i < state.pools.papers.mesh.count; i += 1) {
        const { p } = instance(state.pools.papers.mesh, i)
        expect(Math.hypot(p.x - s.originXZ[0], p.z - s.originXZ[1])).toBeLessThanOrEqual(SWEEP.rangeUnits)
      }
    }
    // 세 공격이 겹쳐도(슬롯 2) 풀은 상한 그대로.
    const extra = [snapshot(SWEEP, BOSS, 'a:1'), snapshot(SWEEP, BOSS, 'b:2'), snapshot(SWEEP, BOSS, 'c:3')].map((x) => at(x, 1500))
    frame(runtime, ...extra)
    expect(state.pools.papers.mesh.count).toBeLessThanOrEqual(state.pools.papers.capacity)
    expect(state.pools.papers.capacity).toBe(16)
    disposeBossProps(runtime)
  })

  // 2026-12-13 QA: 타격 프레임 ~100ms 동안 서류 8장이 보스 얼굴 앞(중심 0.6u · 높이 1.0~1.6u)에 뭉쳤다.
  it('papers leave from the clipboard tip (outside the head footprint), fly only outward and stay low — never across the head', () => {
    const SW = B10_PROP_SPEC.sweep
    const HEAD_CLEAR_RADIUS = 0.4 + Math.hypot(SW.paperSize[0], SW.paperSize[1]) / 2 // 머리 발자국 + 종이 반대각선
    const HEAD_BOTTOM_Y = 0.95 // Mini B10 머리 아래끝(키 ≈ 1.86u의 약 절반)
    expect(SW.paperHandRadiusUnits).toBeGreaterThanOrEqual(HEAD_CLEAR_RADIUS)
    expect(SW.paperHandHeightUnits + SW.paperArcUnits).toBeLessThan(HEAD_BOTTOM_Y)
    expect(SW.paperMinRadiusUnits).toBeGreaterThan(SW.paperHandRadiusUnits) // 바깥으로만
    const { runtime, state } = stageRuntime('stage5')
    const s = snapshot(SWEEP)
    const last = new Map()
    for (let t = s.windupMs - SW.leadMs; t <= s.windupMs + 200; t += 5) {
      frame(runtime, at(s, t))
      for (let i = 0; i < state.pools.papers.mesh.count; i += 1) {
        const { p } = instance(state.pools.papers.mesh, i)
        const r = Math.hypot(p.x - s.originXZ[0], p.z - s.originXZ[1])
        expect(r, `t ${t} paper ${i}`).toBeGreaterThanOrEqual(SW.paperHandRadiusUnits - 1e-6)
        expect(p.y, `t ${t} paper ${i}`).toBeLessThanOrEqual(SW.paperHandHeightUnits + SW.paperArcUnits + 1e-6)
        if (last.has(i)) expect(r).toBeGreaterThanOrEqual(last.get(i) - 1e-6)
        last.set(i, r)
      }
    }
    disposeBossProps(runtime)
  })
})

describe('B05 끝나지 않는 훈화 — 3D notes + "…" bubble', () => {
  it('notes ride each ring band (radius = rule outer − width/2) and never enter the 60° gap or its yellow arrow', () => {
    const s = snapshot(SPEECH)
    const NT = B05_PROP_SPEC.notes
    expect(NT.halfSizeUnits).toBeLessThanOrEqual(s.ringWidthUnits / 2)
    const travel = waveRingTravelMs(s)
    let seen = 0
    for (let t = 0; t <= s.windupMs + s.activeMs; t += 23) {
      for (let k = 0; k < s.ringCount; k += 1) {
        for (let i = 0; i < NT.perRing; i += 1) {
          const p = b05RingNotePlacement(s, k, i, t)
          if (p.scale <= 0) continue
          seen += 1
          expect(t).toBeGreaterThanOrEqual(waveRingEmitMs(s, k))
          expect(t).toBeLessThanOrEqual(waveRingEmitMs(s, k) + travel)
          const outer = s.ringStartRadiusUnits + (s.ringSpeedUnitsPerSec * (t - waveRingEmitMs(s, k))) / 1000
          const d = Math.hypot(p.x - s.originXZ[0], p.z - s.originXZ[1])
          expect(d).toBeCloseTo(outer - s.ringWidthUnits / 2, 6)
          const rel = Math.atan2(Math.sin(p.angle - waveRingGapCenter(s, k)), Math.cos(p.angle - waveRingGapCenter(s, k)))
          expect(Math.abs(rel) - Math.asin(Math.min(1, NT.halfSizeUnits / d))).toBeGreaterThan(s.ringGapRad / 2)
        }
      }
    }
    expect(seen).toBeGreaterThan(100)
    expect(b05RingNotePlacement(s, 0, 0, s.windupMs - 1).scale).toBe(0)   // 고리가 나오기 전엔 없다
    expect(NT.maxNotes).toBe(2 * 24)
  })

  it('bubble shows from windup start until the last ring leaves (2600ms), with no 3D text', () => {
    const s = snapshot(SPEECH)
    expect(waveRingEmitMs(s, s.ringCount - 1)).toBe(SPEECH.arrowLeadMs + (SPEECH.ringCount - 1) * SPEECH.ringIntervalMs)
    expect(b05BubbleScale(s, 500)).toBe(1)
    expect(b05BubbleScale(s, 2600 + B05_PROP_SPEC.bubble.popMs)).toBe(0)
    const { runtime, state } = stageRuntime('stage6')
    frame(runtime, at(s, 500))
    expect(state.pools.bubbles.mesh.count).toBe(1)
    expect(state.pools.dots.mesh.count).toBeLessThanOrEqual(3)
    expect(state.pools.notes.mesh.count).toBe(0)
    frame(runtime, at(s, 1500))
    expect(state.pools.notes.mesh.count).toBeGreaterThan(0)
    frame(runtime, at(s, 3000))
    expect(state.pools.bubbles.mesh.count).toBe(0)
    disposeBossProps(runtime)
  })
})

describe('B05 교가 제창 3절 — staff lines + popping notes', () => {
  it('verses strike at 1400/2300/3200ms (rule) — the verse about to strike is the dark one, staff opens with the floor cross (0.2 → 1, 280ms)', () => {
    const s = snapshot(CHANT, BOSS)
    expect(s.hits.map((h) => h.strikeAtMs)).toEqual([1400, 2300, 3200])
    expect(b05CurrentVerse(s.hits, 0)).toBe(0)
    expect(b05CurrentVerse(s.hits, 1400 + CHANT.activeMs - 1)).toBe(0)
    expect(b05CurrentVerse(s.hits, 1400 + CHANT.activeMs)).toBe(1)
    expect(b05CurrentVerse(s.hits, 3200)).toBe(2)
    expect(b05StaffScale(s.hits[1], 899)).toBe(0)
    expect(b05StaffScale(s.hits[1], 900)).toBeCloseTo(B05_PROP_SPEC.staff.startScale, 9)
    expect(b05StaffScale(s.hits[1], 900 + 280)).toBe(1)
    expect(b05StaffScale(s.hits[0], 1400 + CHANT.activeMs)).toBe(0)
  })

  it('5 thin lines stay inside each 0.8u arm and cover ≤ 30% of it; notes pop only from the strike frame', () => {
    const SF = B05_PROP_SPEC.staff
    const W = CHANT.widthUnits
    expect(((SF.lines - 1) / 2) * W * SF.spacingRatio + SF.thicknessUnits / 2).toBeLessThanOrEqual(W / 2)
    expect((SF.lines * SF.thicknessUnits) / W).toBeLessThanOrEqual(0.3)
    const { runtime, state } = stageRuntime('stage6')
    const s = snapshot(CHANT, BOSS)
    frame(runtime, at(s, 100))
    expect(state.pools.staffHot.mesh.count).toBe(10)          // 1절 십자 두 팔 × 5줄
    expect(state.pools.staffCold.mesh.count).toBe(0)
    for (let i = 0; i < 10; i += 1) {
      const { p, s: sc } = instance(state.pools.staffHot.mesh, i)
      expect(Math.hypot(p.x - s.originXZ[0], p.z - s.originXZ[1])).toBeLessThanOrEqual(W / 2)
      expect(sc.z).toBeLessThanOrEqual(2 * CHANT.rangeUnits + 1e-6)
    }
    frame(runtime, at(s, 1000))
    expect(state.pools.staffHot.mesh.count).toBe(10)
    expect(state.pools.staffCold.mesh.count).toBe(10)         // 2절(45°)은 옅게
    frame(runtime, at(s, 1399))
    expect(state.pools.notes.mesh.count).toBe(0)
    frame(runtime, at(s, 1401))
    expect(state.pools.notes.mesh.count).toBeGreaterThan(0)
    frame(runtime, at(s, 5000))
    expect(state.pools.notes.mesh.count + state.pools.staffHot.mesh.count + state.pools.staffCold.mesh.count).toBe(0)
    disposeBossProps(runtime)
  })
})

describe('W3 shared rules', () => {
  it('reads only snapshot time: the same elapsedMs twice draws the exact same matrices (pauses freeze the props)', () => {
    const { runtime, state } = stageRuntime('stage5')
    const s = snapshot(SWEEP)
    frame(runtime, at(s, 1100))
    const a = Array.from(state.pools.papers.mesh.instanceMatrix.array)
    frame(runtime, at(s, 1100))
    expect(Array.from(state.pools.papers.mesh.instanceMatrix.array)).toEqual(a)
    expect(hash01(123, 4)).toBe(hash01(123, 4))
    disposeBossProps(runtime)
  })

  it('outline only on the solid stamp (1.08); effects (sweep, papers, ink drops, shadows, notes, staff, bubble) have none', () => {
    const b10 = stageRuntime('stage5')
    const b05 = stageRuntime('stage6')
    const backSide = []
    for (const { state } of [b10, b05]) state.group.traverse((o) => { if (o.isMesh && o.material.side === THREE.BackSide) backSide.push(o.name) })
    expect(backSide).toEqual(['b10-stamp-outlines'])
    disposeBossProps(b10.runtime)
    disposeBossProps(b05.runtime)
  })

  it('fixed pool caps, frustumCulled off, Studio-proof, reset hides everything and dispose detaches the group', () => {
    for (const stageId of ['stage5', 'stage6']) {
      const { parent, runtime, state } = stageRuntime(stageId)
      expect(state.group.userData).toMatchObject({ studioNonTunable: true, studioNonFocusable: true })
      state.group.traverse((o) => {
        if (!o.isInstancedMesh) return
        expect(o.frustumCulled).toBe(false)
        expect(o.userData.studioNonFocusable).toBe(true)
      })
      const s = stageId === 'stage5' ? snapshot(STAMP) : snapshot(SPEECH)
      frame(runtime, at(s, 1500))
      resetBossProps(runtime)
      state.group.traverse((o) => { if (o.isInstancedMesh) { expect(o.count).toBe(0); expect(o.visible).toBe(false) } })
      expect(parent.children).toHaveLength(1)
      disposeBossProps(runtime)
      expect(parent.children).toHaveLength(0)
    }
  })

  it('every prop material matches one of the 4 prewarm stub configs (no new shader program after the boss appears)', () => {
    const key = (m) => [m.type, Boolean(m.vertexColors), m.side, m.transparent, m.toneMapped, m.depthWrite].join('|')
    const stubs = createSchoolBossPropPrewarmStubs()
    const warmed = new Set()
    stubs.group.traverse((o) => { if (o.isInstancedMesh) warmed.add(key(o.material)) })
    expect(warmed.size).toBe(4)
    for (const stageId of ['stage5', 'stage6']) {
      const { runtime, state } = stageRuntime(stageId)
      state.group.traverse((o) => { if (o.isMesh) { expect(o.isInstancedMesh).toBe(true); expect(warmed).toContain(key(o.material)) } })
      disposeBossProps(runtime)
    }
    stubs.dispose()
    for (const [boss, stageId] of [['B10', 'stage5'], ['B05', 'stage6']]) {
      expect(getRegisteredPrewarm(`school-boss-props:${boss}`)?.when).toEqual({ bosses: [boss] })
      expect(selectStagePrewarms(getStageRunProfile(stageId)).map((e) => e.key)).toContain(`school-boss-props:${boss}`)
    }
  })

  it('no Math.random, no colliders, no projectile pool, no telegraph-file imports, no 3D text', () => {
    for (const path of ['./B10.js', './B05.js', './schoolBossPropKit.js', '../../../lib/miniBossProps.data.js']) {
      const src = read(path)
      expect(src).not.toMatch(/Math\.random\s*\(/)
      expect(src).not.toMatch(/RigidBody|Collider|collider|enemyProjectilePool/)
      expect(src).not.toMatch(/import[^\n]*(expansionTelegraphs|bossSpecialTelegraphs)/)
      expect(src).not.toMatch(/TextGeometry|fillText|<Text\b/)
    }
  })
})

describe('B05 pose props (MiniBossMesh)', () => {
  const HAND_L = [0.086, -0.299, 0.065]       // 실제 GLB 빌드에서 잰 왼손 자리
  const MIC_HEAD = [0.0544, -0.2076, 0.2056]  // micHead 상자 가운데
  const center = (p) => { const n = p.position.length / 3; const c = [0, 0, 0]; for (let i = 0; i < n; i += 1) for (let a = 0; a < 3; a += 1) c[a] += p.position[i * 3 + a] / n; return c }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

  it('mic windscreen during the speech (b05_p1 windup+active), baton during the anthem (b05_p2 windup+active)', () => {
    const props = getMiniBossPoseProps('B05')
    expect(props.map((p) => [p.name, p.part, p.patternIds.join(), p.phases.join()])).toEqual([
      ['micWindscreen', 'armR', 'b05_p1', 'windup,active'],
      ['conductorBaton', 'armL', 'b05_p2', 'windup,active'],
      ['batonGrip', 'armL', 'b05_p2', 'windup,active'],
    ])
    const [mic, baton] = props
    expect(isMiniBossPosePropVisible(mic, 'b05_p1', 'windup')).toBe(true)
    expect(isMiniBossPosePropVisible(mic, 'b05_p1', 'recovery')).toBe(false)
    expect(isMiniBossPosePropVisible(mic, 'b05_p2', 'windup')).toBe(false)
    expect(isMiniBossPosePropVisible(baton, 'b05_p2', 'active')).toBe(true)
    expect(isMiniBossPosePropVisible(baton, null, null)).toBe(false)
    expect(MINI_BOSS_POSE_PROPS.B05).toBe(props)
  })

  it('triangle data is valid, uses baked palette slots and sits on the mic head / left hand', () => {
    const slots = new Set(MINI_PALETTE_SLOTS.map(([name]) => name))
    for (const p of getMiniBossPoseProps('B05')) {
      expect(slots.has(p.slot)).toBe(true)
      expect(p.index.length % 3).toBe(0)
      expect(Math.max(...p.index)).toBeLessThan(p.position.length / 3)
      for (const v of p.position) expect(Number.isFinite(v)).toBe(true)
    }
    const [mic, baton, grip] = getMiniBossPoseProps('B05')
    expect(dist(center(mic), MIC_HEAD)).toBeLessThan(0.01)
    expect(dist(center(grip), HAND_L)).toBeLessThan(0.03)
    expect(dist(baton.position.slice(-6, -3), center(grip))).toBeLessThan(0.005)
  })
})
