// @vitest-environment jsdom
// 붕어빵 시안 1 정식 모델(bungeoppangClassicCartModel.js) — 예산 · 크기 · 상태 5개 · 외곽선 규칙 · 아저씨 자리.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  CLASSIC_CART_BONES, CLASSIC_CART_WEAR, CLASSIC_CART_YAW, CLASSIC_CART_VENDOR_LOCAL, CLASSIC_CART_SEAT_LOCAL, CLASSIC_CART_MODEL_OFFSET,
  CLASSIC_CART_FALL_SEC, createClassicCart, createClassicCartScene, poseClassicCart, classicCartSteamSources, classicCartBoneTriangles,
  disposeStallObject, meshStats,
} from './bungeoppangClassicCartModel.js'
import { MASCOT_STALL_BONES, createBungeoppangStallScene } from './bungeoppangStallModel.js'

// 캔버스(손글씨 판)를 jsdom에서 만들 수 있게.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }),
})

// 시안 1 실측(F:\ezs-work\bungeoppang-cart-20261205\index.md, 기획 §12-5): 7 드로콜, 3,932 삼각형(몸 1,910 / 외곽선 1,044 / 김 960).
const DESIGN1 = Object.freeze({ drawCalls: 7, triangles: 3932 })
// 스3 자리(기획 §12-3): 가운데 (−6.5, 3.4), 콜라이더 x −7.3 ~ −5.7, z 2.15 ~ 4.65. 스6: (7.3, 2.0).
const S3 = Object.freeze({ id: 'exp_s3_bungeoppang_cart', xUnits: -6.5, zUnits: 3.4, halfXUnits: 0.8, halfZUnits: 1.25 })
const S6 = Object.freeze({ id: 'exp_s6_bungeoppang_cart', xUnits: 7.3, zUnits: 2.0, halfXUnits: 0.8, halfZUnits: 1.25 })

const STATES = Object.freeze({
  intact: {},
  wear66: { wear: CLASSIC_CART_WEAR[1] },
  wear33: { wear: CLASSIC_CART_WEAR[2] },
  wreck: { wear: CLASSIC_CART_WEAR[2], breakSec: CLASSIC_CART_FALL_SEC + 1 },
  cover: { cover: 1 },
})
const HIDDEN_EPS = 1e-3

// 뼈 자세를 적용한 실제 정점(뼈 크기가 사실상 0인 정점 = 감춘 부분은 뺀다)으로 몸 상자를 잰다.
function posedBox(stall, { includeOutline = true } = {}) {
  stall.updateMatrixWorld(true)
  const body = stall.userData.body
  const box = new THREE.Box3(); const v = new THREE.Vector3()
  const bones = stall.userData.bones
  const worldScale = bones.map((b) => b.getWorldScale(new THREE.Vector3()))
  for (const mesh of body.children) {
    if (!mesh.isSkinnedMesh) continue
    if (!includeOutline && /-outline$/.test(mesh.name)) continue
    mesh.skeleton.update()
    const pos = mesh.geometry.attributes.position; const si = mesh.geometry.attributes.skinIndex
    for (let i = 0; i < pos.count; i += 1) {
      const s = worldScale[si.getX(i)]
      if (Math.min(s.x, s.y, s.z) < HIDDEN_EPS) continue
      v.fromBufferAttribute(pos, i)
      mesh.applyBoneTransform(i, v)
      box.expandByPoint(v)
    }
  }
  return box
}
const sizeOf = (box) => box.getSize(new THREE.Vector3())

describe('붕어빵 시안 1 정식 모델 — 예산', () => {
  it('드로콜 ≤ 시안 1(7), 삼각형 ≤ 시안 1 실측 + 덮개', () => {
    const cart = createClassicCart()
    const stats = meshStats(cart)
    const extra = classicCartBoneTriangles(cart)
    console.info('[classic cart] stats', JSON.stringify({ ...stats, ...cart.userData.body.userData.stallTriangles, ...extra }))
    expect(stats.drawCalls).toBeLessThanOrEqual(DESIGN1.drawCalls)
    expect(extra.cover).toBeGreaterThan(0)
    expect(extra.wreck).toBeGreaterThan(0)
    expect(stats.triangles).toBeLessThanOrEqual(DESIGN1.triangles + extra.cover)
    disposeStallObject(cart)
  })

  it('장면(리어카 + 아저씨 + 연출): 아저씨는 스7과 같은 사람(뼈 7개, 같은 삼각형)', () => {
    const scene = createClassicCartScene(S3, { yaw: CLASSIC_CART_YAW.stage3 })
    const s7 = createBungeoppangStallScene({ id: 's7', xUnits: 8.33, zUnits: 0.7, halfXUnits: 1.03, halfZUnits: 1.2 })
    expect(scene.vendor.userData.skeleton.bones.length).toBe(7)
    expect(scene.root.userData.stats.vendor).toEqual(s7.root.userData.stats.vendor)
    console.info('[classic cart] scene', JSON.stringify(scene.root.userData.stats))
    disposeStallObject(scene.root); disposeStallObject(s7.root)
  })
})

describe('붕어빵 시안 1 정식 모델 — 크기·상태', () => {
  it('멀쩡: 약 2.5 × 1.6 × 1.9 u(긴 쪽 × 깊이 × 높이), 발자국이 콜라이더 0.8 × 1.25 반크기 가운데', () => {
    const cart = createClassicCart()
    const box = posedBox(cart)
    const s = sizeOf(box)
    expect(s.x).toBeGreaterThan(2.4); expect(s.x).toBeLessThan(2.62)
    expect(s.z).toBeGreaterThan(1.5); expect(s.z).toBeLessThan(1.7)
    expect(s.y).toBeGreaterThan(1.85); expect(s.y).toBeLessThan(1.98)
    // 원점 옮김 뒤 가운데 = 콜라이더 가운데(±0.06)
    expect((box.min.x + box.max.x) / 2 + CLASSIC_CART_MODEL_OFFSET[0]).toBeCloseTo(0, 1)
    expect((box.min.z + box.max.z) / 2 + CLASSIC_CART_MODEL_OFFSET[1]).toBeCloseTo(0, 1)
    console.info('[classic cart] intact size', s.x.toFixed(3), s.z.toFixed(3), s.y.toFixed(3))
    disposeStallObject(cart)
  })

  it('상태 5개(멀쩡·마모 66%·마모 33%·잔해·덮개)가 모두 만들어지고 NaN 없이 자세가 잡힌다', () => {
    const cart = createClassicCart()
    const out = {}
    for (const [name, state] of Object.entries(STATES)) {
      poseClassicCart(cart, state)
      const box = posedBox(cart)
      const s = sizeOf(box)
      for (const k of ['x', 'y', 'z']) expect(Number.isFinite(s[k])).toBe(true)
      out[name] = { box, s }
    }
    // 마모: 판이 처지고(판 뼈 회전), 차양이 처진다. 잔해: 낮다(좀비가 지나간다). 덮개: 차양보다 조금 높고 넓다.
    expect(out.wreck.box.max.y).toBeLessThan(0.45) // 바닥 위 높이(기둥 밑동은 바닥 아래로 들어가 안 보인다)
    expect(out.cover.box.max.y).toBeGreaterThan(out.intact.box.max.y)
    expect(out.cover.s.x).toBeGreaterThanOrEqual(out.intact.s.x - 1e-6)
    poseClassicCart(cart, STATES.wear33)
    expect(cart.userData.bones[CLASSIC_CART_BONES.sign].rotation.z).toBeCloseTo(0.55, 5)
    expect(cart.userData.bones[CLASSIC_CART_BONES.awning].rotation.x).toBeCloseTo(0.13, 5)
    // 덮개·잔해 때 빛이 꺼진다, 김 줄기 수
    poseClassicCart(cart, STATES.cover)
    expect(cart.userData.glow.visible).toBe(false)
    poseClassicCart(cart, STATES.intact)
    expect(cart.userData.glow.visible).toBe(true)
    expect([0, 1, 2].map((l) => classicCartSteamSources(l))).toEqual([2, 1, 0])
    expect(classicCartSteamSources(0, { cover: 1 })).toBe(0)
    expect(classicCartSteamSources(0, { broken: true })).toBe(0)
    console.info('[classic cart] state sizes', JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v.s.x, v.s.z, v.s.y].map((n) => +n.toFixed(3))]))))
    disposeStallObject(cart)
  })

  it('쉬는 자세 = 멀쩡(덮개·잔해 뼈는 감춰진 채로 만들어진다)', () => {
    const cart = createClassicCart()
    const b = cart.userData.bones
    expect(b[CLASSIC_CART_BONES.cover].scale.x).toBeLessThan(HIDDEN_EPS)
    expect(b[CLASSIC_CART_BONES.wreck].scale.x).toBeLessThan(HIDDEN_EPS)
    const before = posedBox(cart)
    poseClassicCart(cart, STATES.intact)
    const after = posedBox(cart)
    expect(after.min.distanceTo(before.min)).toBeLessThan(1e-5)
    expect(after.max.distanceTo(before.max)).toBeLessThan(1e-5)
    disposeStallObject(cart)
  })
})

describe('붕어빵 시안 1 정식 모델 — 외곽선·렌더러 계약', () => {
  it('외곽선은 몸 하나뿐: 김·빛·바닥 빛·유리·글씨에는 외곽선이 없다', () => {
    const cart = createClassicCart()
    const outlines = []; const effects = []
    cart.traverse((o) => {
      if (!(o.isMesh || o.isSprite)) return
      if (/-outline$/.test(o.name) || o.material?.name === 'schoolyard-prop-outline') outlines.push(o.name)
      if (['stall-steam', 'stall-glow', 'stall-ground-glow', 'stall-glass', 'stall-sign-lettering'].includes(o.name)) effects.push(o)
    })
    expect(outlines).toEqual(['bungeoppang-cart-classic-outline'])
    expect(effects.map((o) => o.name).sort()).toEqual(['stall-glass', 'stall-glow', 'stall-ground-glow', 'stall-sign-lettering', 'stall-steam'])
    for (const o of effects) expect(o.material.side === THREE.BackSide).toBe(false)
    disposeStallObject(cart)
  })

  it('뼈 0~4는 스7 노점(MASCOT_STALL_BONES)과 같은 자리·이름 — 같은 렌더러가 인덱스로 찾는다', () => {
    const cart = createClassicCart()
    const names = cart.userData.bones.map((b) => b.name)
    for (const [key, i] of Object.entries(MASCOT_STALL_BONES)) expect(CLASSIC_CART_BONES[key]).toBe(i)
    expect(names.slice(0, 5)).toEqual(['stall-bone-root', 'stall-bone-base', 'stall-bone-awning', 'stall-bone-sign', 'stall-bone-sign-post'])
    expect(cart.userData.sign).toBeNull() // 글씨는 판과 함께 떨어진다(렌더러가 감추지 않게)
    expect(cart.userData.lettering.isSkinnedMesh).toBe(true)
    disposeStallObject(cart)
  })

  it('새 텍스처는 손글씨 판 1장뿐(+ 공용 빛 번짐)', () => {
    const cart = createClassicCart()
    const maps = new Set()
    cart.traverse((o) => { if (o.material?.map) maps.add(o.material.map) })
    expect(maps.size).toBe(2)
    disposeStallObject(cart)
  })
})

describe('붕어빵 시안 1 정식 모델 — 방향·아저씨 자리', () => {
  const front = (yaw) => [Math.sin(yaw), Math.cos(yaw)] // 로컬 +z(카운터) → 월드
  it('스3 카운터 +x, 스6 카운터 −x, 긴 쪽 = 월드 z', () => {
    expect(front(CLASSIC_CART_YAW.stage3)[0]).toBeCloseTo(1, 6)
    expect(front(CLASSIC_CART_YAW.stage6)[0]).toBeCloseTo(-1, 6)
    const scene = createClassicCartScene(S3)
    scene.stall.updateMatrixWorld(true)
    const s = sizeOf(new THREE.Box3().setFromObject(scene.stall.userData.body.userData.solidMesh, true))
    expect(s.z).toBeGreaterThan(s.x)
    disposeStallObject(scene.root)
  })

  it('스3: 아저씨 자리 = 기획 §12-3b (−6.6, 5.2), 콜라이더 밖, 카운터 쪽을 본다', () => {
    const scene = createClassicCartScene(S3, { stage: 'stage3' })
    expect(scene.home.x).toBeCloseTo(-6.6, 6); expect(scene.home.z).toBeCloseTo(5.2, 6)
    expect(scene.vendor.rotation.y).toBeCloseTo(CLASSIC_CART_YAW.stage3, 6)
    // 아저씨 몸(어깨 반폭 0.35)이 콜라이더 끝(z 4.65)에서 떨어져 있다
    expect(scene.home.z - 0.35).toBeGreaterThan(S3.zUnits + S3.halfZUnits)
    // 주저앉는 자리는 무대 안(스3 반폭 7.5)
    expect(Math.abs(scene.seat.x)).toBeLessThan(7.5 - 0.3)
    // 잔해 차양 천(콜라이더 기준 긴 쪽 −0.93 ~ 1.31) 밖에 앉는다(몸 반경 0.3)
    expect(Math.abs(scene.seat.z - S3.zUnits)).toBeGreaterThan(1.31 + 0.3)
    expect(CLASSIC_CART_SEAT_LOCAL.length).toBe(2)
    disposeStallObject(scene.root)
  })

  it('스6(stage 묶음): 바퀴 끝 = 기획 §12-3b (7.5, 3.9), 카운터 −x. 손잡이 끝을 고르면 북쪽 (7.4, 0.2)', () => {
    const b = createClassicCartScene(S6, { stage: 'stage6' })
    expect(b.yaw).toBeCloseTo(CLASSIC_CART_YAW.stage6, 6)
    expect(b.home.x).toBeCloseTo(7.5, 6); expect(b.home.z).toBeCloseTo(3.9, 6)
    expect(b.home.z - 0.35).toBeGreaterThan(S6.zUnits + S6.halfZUnits)
    expect(b.seat.x).toBeLessThan(8.5 - 0.3)
    const a = createClassicCartScene(S6, { stage: 'stage6', vendorLocal: CLASSIC_CART_VENDOR_LOCAL })
    expect(a.home.x).toBeCloseTo(7.4, 6); expect(a.home.z).toBeCloseTo(0.2, 6)
    disposeStallObject(a.root); disposeStallObject(b.root)
  })
})
