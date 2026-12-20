// @vitest-environment jsdom
// 노점·리어카가 "좀비처럼" 맞는 연출(2026-12-06 Terry, threemini) — breakableStallHitFx.js + 런타임 맞음 기록 + 주인 반응.
// 규칙·HP·쿨다운·누가 깎나는 바뀌지 않는다(breakableStallRuntime.damagers.test.js 그대로). 여기는 그림이 읽는 숫자만 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { enemyPool, playerPos } from '../lib/refs.js'
import { saleCrowdTagFor } from '../lib/expansionSpawns.js'
import { BUNGEOPPANG_STALL_RULES, VENDOR_PHASE, claimStallContact, shutterStallSet } from '../lib/bungeoppangStall.js'
import { getMarketBreakableStallDefs } from './MarketBreakableStalls.jsx'
import { createBreakableStallRuntime, scanBreakableStallContacts } from './breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'
import {
  STALL_HIT_FX, attachStallHitSlot, cancelStallHitPulse, createStallHitFx, createStallHitPulse, disposeStallHitFx, poseStallRecoil,
  getStallFlashTwin, sampleStallHitPulse, stallGaugeVisible, stallHitStrength, stepStallHitSlot, stepStallHitSparks, triggerStallHitPulse,
} from './breakableStallHitFx.js'
import { VENDOR_FLINCH_SEC, isVendorCalmAtStall, poseVendorRig, vendorStallMood } from './breakableStallVendorPose.js'
import { getSchoolyardPropMaterial } from './expansion/schoolyardProps.js'

// 툰 그라디언트·손글씨 판·간판 글씨 캔버스가 jsdom에서 만들어지게(MarketProps.test.js와 같은 가짜).
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  stroke() {}, moveTo() {}, lineTo() {}, closePath() {}, rect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, setLineDash() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }),
})

const ID = 'qa_hitfx_stall'
const RECT = Object.freeze({ x: 0, z: 0, halfX: 1, halfZ: 0.5 })
const DEF = Object.freeze({ id: ID, rect: RECT, home: { x: 0, z: 1.2, yaw: 0 }, seat: null })

function spawnBody(x, z, saleCrowd = undefined) {
  const handle = { index: -1, generation: 0 }
  enemyPool.spawnInto(handle, { type: 'E113', x, y: 0.37, z, hp: 28, maxHp: 28, visualScale: 4 / 3, saleCrowd })
  return handle.index
}

beforeEach(() => {
  enemyPool.reset()
  playerPos.set(0, 0, 40)
})
afterEach(() => {
  enemyPool.reset()
  restoreBreakableStageObstacle(ID)
  for (const d of getMarketBreakableStallDefs('stage8')) restoreBreakableStageObstacle(d.id)
})

describe('런타임 맞음 기록(깎인 검사마다)', () => {
  it('좀비 한 마리: 1몸, 미는 쪽 → 노점 가운데 방향, 접촉점은 사각형 변, 로사리 아님, hitSeq +1', () => {
    const rt = createBreakableStallRuntime('stage7', [DEF])
    const e = rt.set.entries[0]
    expect(e.hitSeq).toBe(0)
    spawnBody(0, 0.8) // 북쪽 변(z 0.5) 바깥
    scanBreakableStallContacts(rt, 1000)
    expect(e.hitN).toBe(1); expect(e.hitHpLost).toBe(1); expect(e.hitRosari).toBe(false); expect(e.hitSeq).toBe(1)
    expect(e.hitDirX).toBeCloseTo(0, 6); expect(e.hitDirZ).toBeCloseTo(-1, 6)
    expect(e.hitX).toBeCloseTo(0, 6); expect(e.hitZ).toBeCloseTo(0.5, 6)
    // 쿨다운 안(100ms 뒤): 깎지 않았으니 기록 없음
    scanBreakableStallContacts(rt, 1100)
    expect(e.hitN).toBe(0); expect(e.hitSeq).toBe(1)
  })

  it('좀비 + 로사리 한 검사 = 2몸, 로사리 쪽에서 민 것으로(노점은 로사리 반대로)', () => {
    const rt = createBreakableStallRuntime('stage7', [DEF])
    const e = rt.set.entries[0]
    spawnBody(0, 0.8)
    playerPos.set(0, 0, -0.6)
    scanBreakableStallContacts(rt, 1000)
    expect(e.hitN).toBe(2); expect(e.hitHpLost).toBe(2); expect(e.hitRosari).toBe(true)
    expect(e.hitDirZ).toBeCloseTo(1, 6) // 로사리(남쪽) → 북쪽으로 밀린다
    expect(e.hitZ).toBeCloseTo(-0.5, 6)
    expect(stallHitStrength(e.hitN)).toBeCloseTo(1.3, 6)
  })

  it('규칙은 그대로: 좀비 1 + 로사리 5초 = HP 30 → 20(damagers 테스트와 같은 값)', () => {
    const rt = createBreakableStallRuntime('stage7', [DEF])
    spawnBody(0, 0.8); playerPos.set(0, 0, -0.6)
    for (let k = 1; k <= 5; k += 1) scanBreakableStallContacts(rt, k * 1000)
    expect(rt.set.entries[0].stall.hp).toBe(20)
    expect(rt.set.entries[0].hitSeq).toBe(5)
  })

  it('덮개(스3·스6) 뒤로는 기록 없음', () => {
    const rt = createBreakableStallRuntime('stage3', [DEF])
    const e = rt.set.entries[0]
    shutterStallSet(rt.set)
    expect(e.stall.shuttered).toBe(true)
    spawnBody(0, 0.8); playerPos.set(0, 0, -0.6)
    for (let k = 1; k <= 3; k += 1) scanBreakableStallContacts(rt, k * 1000)
    expect(e.hitN).toBe(0); expect(e.hitSeq).toBe(0); expect(e.stall.hp).toBe(30)
  })

  it('부서진 뒤로는 기록 없음', () => {
    const rt = createBreakableStallRuntime('stage7', [DEF])
    const e = rt.set.entries[0]
    e.stall.hp = 1
    spawnBody(0, 0.8)
    scanBreakableStallContacts(rt, 1000)
    expect(e.contact).toBe('broken')
    const seq = e.hitSeq
    playerPos.set(0, 0, -0.6)
    for (let k = 2; k <= 4; k += 1) scanBreakableStallContacts(rt, k * 1000)
    expect(e.hitN).toBe(0); expect(e.hitSeq).toBe(seq)
  })

  it('스8: 그 노점 세일 손님만 기록(보통 좀비·로사리는 0)', () => {
    const rt = createBreakableStallRuntime('stage8', getMarketBreakableStallDefs('stage8'))
    const e = rt.set.byId.get('exp_s8_stall_ea1')
    const R = 0.28 * 4 / 3
    // ea1(2026-12-09 배치 A2): (0.3, −13.31) 183° — 돈 상자. 동쪽 옆 끝 면(로컬 x 1.2)에 붙인다. 로컬 → 월드: rect.cosY/sinY.
    const rect = rt.rects[rt.set.entries.indexOf(e)]
    expect(rect.rotationY).toBeCloseTo(-3 * Math.PI / 180, 12)
    const at = (lx, lz) => [rect.x + lx * rect.cosY + lz * rect.sinY, rect.z - lx * rect.sinY + lz * rect.cosY]
    spawnBody(...at(1.2 + R, 0.4)) // 보통 좀비
    const [px, pz] = at(1.3, 0)
    playerPos.set(px, 0, pz) // 로사리
    for (let k = 1; k <= 3; k += 1) scanBreakableStallContacts(rt, k * 1000)
    for (const x of rt.set.entries) { expect(x.hitSeq, x.id).toBe(0) }
    spawnBody(...at(1.2 + R, -0.4), saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25))
    scanBreakableStallContacts(rt, 4000)
    expect(e.hitN).toBe(1); expect(e.hitRosari).toBe(false); expect(e.hitSeq).toBe(1)
    expect(e.hitDirX).toBeLessThan(-0.9) // 동쪽(문 쪽)에서 밀어 서쪽으로
    // 접촉점은 돈 면 위(노점 로컬 x = 1.2).
    const lx = (e.hitX - rect.x) * rect.cosY - (e.hitZ - rect.z) * rect.sinY
    expect(lx).toBeCloseTo(1.2, 9)
    for (const x of rt.set.entries) if (x !== e) expect(x.hitSeq, x.id).toBe(0)
  })
})

describe('맞음 한 번의 시간표', () => {
  const out = {}
  it('번쩍임 ×2.6, 90ms — 세기와 무관', () => {
    for (const n of [1, 4]) {
      const p = triggerStallHitPulse(createStallHitPulse(), 10, n, 1, 0)
      expect(sampleStallHitPulse(p, 10, out).flash).toBe(2.6)
      expect(sampleStallHitPulse(p, 10.089, out).flash).toBe(2.6)
      expect(sampleStallHitPulse(p, 10.0901, out).flash).toBe(1)
    }
  })

  it('밀림: 0.10u 꼭대기, 140ms에 정확히 0으로, 그 뒤로 0', () => {
    const p = triggerStallHitPulse(createStallHitPulse(), 5, 1, 0, 1)
    expect(sampleStallHitPulse(p, 5, out).recoil).toBe(0)
    let peak = 0
    for (let ms = 0; ms <= 140; ms += 1) peak = Math.max(peak, sampleStallHitPulse(p, 5 + ms / 1000, out).recoil)
    expect(peak).toBeCloseTo(STALL_HIT_FX.recoilUnits, 3)
    expect(sampleStallHitPulse(p, 5 + STALL_HIT_FX.recoilSec / 2, out).tilt).toBeGreaterThan(0)
    expect(sampleStallHitPulse(p, 5.1401, out).recoil).toBe(0)
    expect(sampleStallHitPulse(p, 5.1401, out).tilt).toBe(0)
    expect(sampleStallHitPulse(p, 5.1399, out).recoil).toBeLessThan(1e-6)
    expect(sampleStallHitPulse(p, 7, out).recoil).toBe(0)
    expect(sampleStallHitPulse(p, 7, out).active).toBe(false)
    expect(sampleStallHitPulse(cancelStallHitPulse(p), 5.05, out).recoil).toBe(0)
  })

  it('세기 ×(1 + 0.3(n−1)), 최대 1.6 — 밀림·터짐에만', () => {
    expect([1, 2, 3, 4, 10].map(stallHitStrength)).toEqual([1, 1.3, 1.6, 1.6, 1.6])
    const p = triggerStallHitPulse(createStallHitPulse(), 0, 9, 0, 1)
    let peak = 0
    for (let ms = 0; ms <= 140; ms += 1) peak = Math.max(peak, sampleStallHitPulse(p, ms / 1000, out).recoil)
    expect(peak).toBeCloseTo(STALL_HIT_FX.recoilUnits * 1.6, 3)
  })
})

describe('HP 막대 보이기', () => {
  it('다 찬 동안 숨김 · 깎이면 보임 · 덮개/셔터·부서짐 숨김', () => {
    const s = { hp: 30, maxHp: 30, broken: false, shuttered: false }
    expect(stallGaugeVisible(s)).toBe(false)
    s.hp = 29; expect(stallGaugeVisible(s)).toBe(true)
    s.shuttered = true; expect(stallGaugeVisible(s)).toBe(false)
    s.shuttered = false; s.broken = true; expect(stallGaugeVisible(s)).toBe(false)
    expect(stallGaugeVisible(null)).toBe(false)
  })
})

describe('연출 묶음(번쩍임 재질 · 밀림 자세 · 막대 · 정리)', () => {
  function rig() {
    const shared = getSchoolyardPropMaterial()
    const sharedColor = shared.color.clone()
    const solid = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), shared)
    const visual = new THREE.Group(); visual.add(solid); visual.position.set(3, 0, 4); visual.rotation.y = 0.7
    const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared) // 같은 공용 재질을 쓰는 다른 소품
    const fx = createStallHitFx(1)
    attachStallHitSlot(fx, 0, { visual, yaw: 0.7, solidMesh: solid, rect: { x: 3, z: 4, halfX: 1, halfZ: 0.5 }, gaugeY: 2.3 })
    const stall = { hp: 30, maxHp: 30, broken: false, shuttered: false }
    const entry = { hitSeq: 0, hitN: 0, hitDirX: 1, hitDirZ: 0, hitX: 2, hitZ: 4, stall, vendor: { phase: VENDOR_PHASE.IDLE, x: 3, z: 5.5, yaw: Math.PI } }
    return { shared, sharedColor, solid, visual, other, fx, stall, entry, camera: new THREE.PerspectiveCamera() }
  }

  it('몸 재질은 공용 그대로, 번쩍이는 90ms만 공용 짝 재질 — 공용 재질(다른 소품)은 그대로, 90ms 뒤 원래 재질', () => {
    const { shared, sharedColor, solid, other, fx, stall, entry, camera } = rig()
    expect(solid.material).toBe(shared) // 노점마다 복제하지 않는다(opt #32)
    stall.hp = 29; entry.hitSeq = 1; entry.hitN = 1
    stepStallHitSlot(fx, 0, entry, 1, camera, BUNGEOPPANG_STALL_RULES)
    expect(solid.material).not.toBe(shared)
    expect(solid.material).toBe(getStallFlashTwin(shared))
    expect(solid.material.onBeforeCompile).toBe(shared.onBeforeCompile) // 셰이더 패치 유지 → 같은 프로그램
    expect(solid.material.color.r).toBeCloseTo(sharedColor.r * 2.6, 5)
    expect(shared.color.equals(sharedColor)).toBe(true)
    expect(other.material).toBe(shared)
    stepStallHitSlot(fx, 0, entry, 1.09, camera, BUNGEOPPANG_STALL_RULES)
    expect(solid.material).toBe(shared)
    expect(solid.material.color.equals(sharedColor)).toBe(true)
    disposeStallHitFx(fx)
    expect(solid.material).toBe(shared) // 돌려놓는다
  })

  it('노점 넷이 같은 공용 재질이면 번쩍임 짝도 하나 — 노점 수만큼 재질이 늘지 않는다(opt #32)', () => {
    const shared = getSchoolyardPropMaterial()
    const fx = createStallHitFx(4)
    const camera = new THREE.PerspectiveCamera()
    const solids = []
    for (let i = 0; i < 4; i += 1) {
      const solid = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), shared)
      const visual = new THREE.Group(); visual.add(solid)
      attachStallHitSlot(fx, i, { visual, solidMesh: solid, rect: { x: i * 3, z: 0, halfX: 1, halfZ: 0.5 }, gaugeY: 2 })
      solids.push(solid)
    }
    const materials = new Set()
    for (let i = 0; i < 4; i += 1) {
      const stall = { hp: 29, maxHp: 30, broken: false, shuttered: false }
      stepStallHitSlot(fx, i, { hitSeq: 1, hitN: 1, hitDirX: 1, hitDirZ: 0, hitX: i * 3, hitZ: 0, stall, vendor: { phase: VENDOR_PHASE.IDLE, x: i * 3, z: 1.5, yaw: Math.PI } }, 5, camera, BUNGEOPPANG_STALL_RULES)
    }
    for (const s of solids) materials.add(s.material)
    expect(materials.size).toBe(1)
    expect([...materials][0]).not.toBe(shared)
    disposeStallHitFx(fx)
    for (const s of solids) expect(s.material).toBe(shared)
  })

  it('보이는 그룹만 밀렸다가 정확히 제자리·yaw로, 불꽃은 접촉점 바깥에서 180ms', () => {
    const { visual, fx, stall, entry, camera } = rig()
    stall.hp = 29; entry.hitSeq = 1; entry.hitN = 1
    let maxDx = 0
    for (let ms = 0; ms <= 200; ms += 10) {
      stepStallHitSlot(fx, 0, entry, 1 + ms / 1000, camera, BUNGEOPPANG_STALL_RULES)
      stepStallHitSparks(fx, 1 + ms / 1000)
      poseStallRecoil(fx, 0, 3, 4)
      maxDx = Math.max(maxDx, visual.position.x - 3)
      if (ms === 0) {
        const sp = fx.sparks.find((s) => s.mesh.visible)
        expect(sp.mesh.position.x).toBeCloseTo(2 - STALL_HIT_FX.sparkOut, 6) // 미는 쪽(서쪽)으로 조금 바깥
      }
    }
    expect(maxDx).toBeGreaterThan(0.08)
    expect(visual.position.x).toBe(3); expect(visual.position.z).toBe(4)
    expect(visual.rotation.x).toBe(0); expect(visual.rotation.y).toBeCloseTo(0.7, 9); expect(visual.rotation.z).toBe(0)
    expect(fx.sparks.every((s) => !s.mesh.visible)).toBe(true)
    disposeStallHitFx(fx)
  })

  it('막대: 다 찬 동안 숨김 → 깎이면 보임 → 셔터면 숨김, 밀림도 멈춤', () => {
    const { visual, fx, stall, entry, camera } = rig()
    stepStallHitSlot(fx, 0, entry, 0.5, camera, BUNGEOPPANG_STALL_RULES)
    expect(fx.slots[0].gauge.group.visible).toBe(false)
    stall.hp = 20; entry.hitSeq = 1; entry.hitN = 3
    stepStallHitSlot(fx, 0, entry, 1, camera, BUNGEOPPANG_STALL_RULES)
    expect(fx.slots[0].gauge.group.visible).toBe(true)
    expect(fx.slots[0].gauge.fill.scale.x).toBeCloseTo(STALL_HIT_FX.gaugeWidth * 20 / 30, 6)
    stall.shuttered = true
    stepStallHitSlot(fx, 0, entry, 1.02, camera, BUNGEOPPANG_STALL_RULES)
    poseStallRecoil(fx, 0, 3, 4)
    expect(fx.slots[0].gauge.group.visible).toBe(false)
    expect(visual.position.x).toBe(3)
    // 셔터 뒤 새 기록이 와도(그럴 일은 없지만) 연출 없음
    entry.hitSeq = 2
    stepStallHitSlot(fx, 0, entry, 1.05, camera, BUNGEOPPANG_STALL_RULES)
    expect(fx.slots[0].sample.flash).toBe(1)
    disposeStallHitFx(fx)
  })
})

describe('주인 반응 단계(가게 자리 평소 자세만)', () => {
  const stallAt = (hp) => ({ hp, maxHp: 30, broken: false, shuttered: false })
  it('HP 66% 초과 0 · 66% 이하 1 · 33% 이하 2 (HP 30: 20→0, 19→1, 10→1, 9→2)', () => {
    const mood = (hp) => vendorStallMood(VENDOR_PHASE.IDLE, stallAt(hp), BUNGEOPPANG_STALL_RULES)
    expect([30, 20, 19, 10, 9, 1].map(mood)).toEqual([0, 0, 1, 1, 2, 2])
  })
  it('분노·추격·한숨·돌아옴·앉음, 덮개·부서짐이면 0', () => {
    for (const phase of [VENDOR_PHASE.ENRAGED, VENDOR_PHASE.CHASE, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.BARRAGE, VENDOR_PHASE.RECOVER, VENDOR_PHASE.CALM, VENDOR_PHASE.RETURN, VENDOR_PHASE.SEATED]) {
      expect(vendorStallMood(phase, stallAt(5), BUNGEOPPANG_STALL_RULES), phase).toBe(0)
      expect(isVendorCalmAtStall(phase, stallAt(5)), phase).toBe(false)
    }
    expect(vendorStallMood(VENDOR_PHASE.IDLE, { ...stallAt(5), shuttered: true }, BUNGEOPPANG_STALL_RULES)).toBe(0)
    expect(vendorStallMood(VENDOR_PHASE.IDLE, { ...stallAt(0), broken: true }, BUNGEOPPANG_STALL_RULES)).toBe(0)
  })

  function fakeVendor() {
    const vendor = new THREE.Group()
    const names = ['root', 'body', 'head', 'armL', 'armR', 'legL', 'legR']
    vendor.userData.bones = Object.fromEntries(names.map((n) => [n, new THREE.Object3D()]))
    return vendor
  }
  const snap = (vendor) => Object.values(vendor.userData.bones).flatMap((b) => [...b.position.toArray(), ...b.rotation.toArray().slice(0, 3)])

  it('반응 없음(react null 또는 0단계·움찔 0)이면 기존 자세와 같다', () => {
    const v = { phase: VENDOR_PHASE.IDLE, x: 1, z: 2, yaw: 0.3 }
    const a = fakeVendor(); const b = fakeVendor(); const c = fakeVendor()
    poseVendorRig(a, v, 1.7, 0.5)
    poseVendorRig(b, v, 1.7, 0.5, null)
    poseVendorRig(c, v, 1.7, 0.5, { flinch: 0, mood: 0, rel: 1 })
    expect(snap(b)).toEqual(snap(a)); expect(snap(c)).toEqual(snap(a))
  })

  it('움찔(몸 뒤로) · 1단계 리어카 쪽으로 돌아봄 · 2단계 왼팔 들어 흔듦', () => {
    const v = { phase: VENDOR_PHASE.IDLE, x: 0, z: 0, yaw: 0 }
    const base = fakeVendor(); poseVendorRig(base, v, 0.9, 0)
    const fl = fakeVendor(); poseVendorRig(fl, v, 0.9, 0, { flinch: 1, mood: 0, rel: 0 })
    expect(fl.userData.bones.body.rotation.x).toBeLessThan(base.userData.bones.body.rotation.x)
    const m1 = fakeVendor(); poseVendorRig(m1, v, 0.9, 0, { flinch: 0, mood: 1, rel: 1.0 }) // t 0.9 = 고개 젓기 쉬는 구간
    expect(m1.userData.bones.head.rotation.y).toBeCloseTo(0.6, 6)
    expect(m1.userData.bones.body.rotation.y).toBeCloseTo(0.35, 6)
    expect(m1.userData.bones.armL.rotation.x).toBe(base.userData.bones.armL.rotation.x)
    const m2 = fakeVendor(); poseVendorRig(m2, v, 0.9, 0, { flinch: 0, mood: 2, rel: 1.0 })
    expect(m2.userData.bones.armL.rotation.x).toBeLessThan(-2.3)
    // 다른 단계에서는 반응을 넘겨도 무시(분노 자세 그대로)
    const r1 = fakeVendor(); const r2 = fakeVendor(); const rage = { ...v, phase: VENDOR_PHASE.ENRAGED }
    poseVendorRig(r1, rage, 0.9, 0.2); poseVendorRig(r2, rage, 0.9, 0.2, { flinch: 1, mood: 2, rel: 1 })
    expect(snap(r2)).toEqual(snap(r1))
    expect(VENDOR_FLINCH_SEC).toBeGreaterThan(0.1)
  })

  it('맞음 묶음이 주인 반응을 채운다: 평소 자세 + 마모 2단계 = 2, 맞은 직후 움찔', () => {
    const fx = createStallHitFx(1)
    const visual = new THREE.Group()
    attachStallHitSlot(fx, 0, { visual, rect: { x: 0, z: 0, halfX: 1, halfZ: 0.5 }, gaugeY: 2 })
    const stall = stallAt(9)
    const entry = { hitSeq: 1, hitN: 1, hitDirX: 0, hitDirZ: 1, hitX: 0, hitZ: -0.5, stall, vendor: { phase: VENDOR_PHASE.IDLE, x: 0, z: 2, yaw: 0 } }
    stepStallHitSlot(fx, 0, entry, 3, null, BUNGEOPPANG_STALL_RULES)
    stepStallHitSlot(fx, 0, entry, 3 + VENDOR_FLINCH_SEC / 2, null, BUNGEOPPANG_STALL_RULES)
    const r = fx.slots[0].react
    expect(r.mood).toBe(2)
    expect(r.flinch).toBeCloseTo(1, 6)
    expect(Math.abs(r.rel)).toBeCloseTo(Math.PI, 6) // 주인 정면(+z)의 반대쪽에 리어카
    entry.vendor.phase = VENDOR_PHASE.ENRAGED
    stepStallHitSlot(fx, 0, entry, 3.1, null, BUNGEOPPANG_STALL_RULES)
    expect(r.mood).toBe(0); expect(r.flinch).toBe(0)
    disposeStallHitFx(fx)
  })
})

describe('실제 모델에 걸기(스3·스6 리어카 · 스7 노점 · 스8 노점)', () => {
  it('세 컴포넌트가 불러와지고, 실제 몸 메시 재질만 노점 몫으로 바뀌며(주인·외곽선은 그대로), 막대는 차양 위', async () => {
    const [{ default: Classic }, { default: Village }, { default: Market }] = await Promise.all([
      import('./ClassicCartStall.jsx'), import('./VillageBungeoppangStall.jsx'), import('./MarketBreakableStalls.jsx'),
    ])
    for (const c of [Classic, Village, Market]) expect(typeof c).toBe('function')
    const { createClassicCartScene } = await import('./expansion/bungeoppangClassicCartModel.js')
    const { createBungeoppangStallScene, disposeStallObject } = await import('./expansion/bungeoppangStallModel.js')
    const { getSchoolyardOutlineMaterial } = await import('./expansion/schoolyardProps.js')
    const shared = getSchoolyardPropMaterial()
    const data = { id: 'qa_cart', xUnits: 0, zUnits: 0, halfXUnits: 0.8, halfZUnits: 1.25 }
    const scenes = [
      ['classic', createClassicCartScene(data, { stage: 'stage3' }), (ud) => ud.lettering?.material, [2.1, 2.6]],
      ['mascot', createBungeoppangStallScene({ ...data, halfXUnits: 1.4, halfZUnits: 1 }), (ud) => ud.sign?.material, [2.9, 3.4]],
    ]
    for (const [name, scene, own, [lo, hi]] of scenes) {
      const fx = createStallHitFx(1)
      const ud = scene.stall.userData
      const solid = ud.body.userData.solidMesh
      const hull = ud.body.children.find((o) => /-outline$/.test(o.name))
      const { stallGaugeYFor } = await import('./breakableStallHitFx.js')
      const y = stallGaugeYFor(solid)
      expect(y, name).toBeGreaterThan(lo); expect(y, name).toBeLessThan(hi)
      attachStallHitSlot(fx, 0, { visual: scene.stall, yaw: scene.yaw, solidMesh: solid, ownMaterials: [own(ud)], rect: scene.rect, gaugeY: y, center: scene.origin })
      expect(solid.material, name).toBe(shared) // 번쩍일 때만 짝 재질
      expect(fx.slots[0].restoreMesh, name).toBe(solid)
      expect(hull.material, name).toBe(getSchoolyardOutlineMaterial()) // 외곽선은 번쩍이지 않는다
      expect(scene.vendor.userData.solidMesh.material, name).toBe(shared) // 주인은 번쩍이지 않는다
      expect(fx.slots[0].flashMats.length, name).toBe(1) // 이 노점만 쓰는 재질(글씨판·간판)
      disposeStallHitFx(fx)
      expect(solid.material, name).toBe(shared)
      disposeStallObject(scene.root)
    }
  })

  it('스8 노점 몸(외곽선 없는 큰 몸 그대로)에 걸고 돌려놓는다', async () => {
    const { EXPANSION_STAGES } = await import('../lib/expansionContent.js')
    const { createMarketSellingStall } = await import('./expansion/marketStallModel.js')
    const { stallGaugeYFor } = await import('./breakableStallHitFx.js')
    const defs = getMarketBreakableStallDefs('stage8')
    const obstacles = new Map(EXPANSION_STAGES.stage8.layout.obstacles.map((o) => [o.id, o]))
    const fx = createStallHitFx(defs.length)
    // 2026-12-09 배치 A2: 스8 노점 몸은 공용 소품 재질 대신 지붕 흐리기 셸 재질(market-stall-shell, 노점 넷 공용)을 쓴다 —
    // 맞음 연출은 그것을 복제해 번쩍이고, 끝나면 그 공용 셸 재질로 돌려놓아야 한다.
    const shared = createMarketSellingStall(obstacles.get(defs[0].id)).userData.body.userData.solidMesh.material
    expect(shared.name).toBe('market-stall-shell')
    expect(shared).not.toBe(getSchoolyardPropMaterial())
    const objs = defs.map((d, i) => {
      const obj = createMarketSellingStall(obstacles.get(d.id))
      const solid = obj.userData.body.userData.solidMesh
      expect(solid.material, d.id).toBe(shared)
      const outlinesBefore = obj.userData.body.children.filter((o) => /-outline$/.test(o.name)).length
      attachStallHitSlot(fx, i, { visual: obj.userData.stall, yaw: obj.userData.yaw, solidMesh: solid, rect: d.rect, gaugeY: stallGaugeYFor(solid), center: obj.userData.origin })
      expect(solid.material, d.id).toBe(shared) // 번쩍일 때만 공용 짝 재질
      expect(fx.slots[i].restoreMesh, d.id).toBe(solid)
      expect(obj.userData.body.children.filter((o) => /-outline$/.test(o.name)).length, d.id).toBe(outlinesBefore)
      expect(fx.slots[i].gauge.group.position.y, d.id).toBeGreaterThan(1.8)
      return { obj, solid }
    })
    disposeStallHitFx(fx)
    for (const { solid } of objs) expect(solid.material).toBe(shared)
  })
})

describe('QA 손 피해도 같은 길(claimStallContact는 그대로)', () => {
  it('claimStallContact 값 불변: 1 깎고 1초 쿨다운', () => {
    const s = { hp: 30, maxHp: 30, broken: false, shuttered: false, hits: 0, cooldowns: new Map(), lastHitMs: 0, brokenAtMs: 0 }
    expect(claimStallContact(s, 'a', 0, BUNGEOPPANG_STALL_RULES)).toBe('hit')
    expect(claimStallContact(s, 'a', 500, BUNGEOPPANG_STALL_RULES)).toBe(null)
    expect(s.hp).toBe(29)
  })
})
