// @vitest-environment jsdom
// Stage 5 B10 · Stage 6 B05 Kenney Mini 보스 메시(Terry 2026-11-21 "둘 다 안 A"). 실제 GLB를 node에서 읽어 빌드·렌더한다.
import React, { act } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import ZombieMesh from './ZombieMesh.jsx'
import { MiniBossModel, MINI_BOSS_FACE_PLANE } from './MiniBossMesh.jsx'
import { buildMiniBoss } from '../lib/miniBossGeometry.js'
import { B05_CHANT_STRIKE, MINI_BOSS_POSES, MINI_BOSS_TYPES, MINI_BOSS_VISUALS, getMiniBossVisual } from '../lib/miniBossRoster.js'
import MINI_BOSS_PROPS from '../lib/miniBossProps.data.js'
import { VILLAGE_BOSS_PROPS } from '../lib/villageBossProps.js'
import { MARKET_BOSS_PROPS } from '../lib/marketBossProps.js'
import { B12_PATTERN_POSES, getMiniBossPoseProps } from '../lib/miniBossRoster.js'
import { MINI_BODY_IDS, MINI_PALETTE_SLOT_INDEX, miniPaletteKeyAt } from '../lib/miniZombieRoster.js'
import { readMiniZombieScene } from '../lib/miniZombieGeometry.js'
import { createOutlineGeometry } from '../lib/projectileZombieShotGeometry.js'
import { AUTHORED_ATTACK_BOSSES, STAGE5_BOSS_STATS } from '../lib/stage5ViceBoss.js'
import { EXPANSION_BOSSES } from '../lib/expansionContent.js'
import { commitFirebaseStudioRuntime } from '../lib/studioRuntimeState.js'

extend(THREE)
const GLB_URL = resolve(process.cwd(), 'src/assets/models/kenney_mini/mini_zombies_kenney.glb')
let gltf = null
let raw = null
beforeAll(async () => {
  const bytes = readFileSync(GLB_URL)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'test_stub_textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }))
  await MeshoptDecoder.ready
  // jsdom 환경: Buffer의 ArrayBuffer를 그대로 넘기면 GLTFLoader가 GLB로 알아보지 못한다 → 이 환경의 ArrayBuffer로 복사.
  const ab = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(ab).set(bytes)
  gltf = await new Promise((done, fail) => loader.parse(ab, '', done, fail))
  raw = readMiniZombieScene(gltf.scene)
})

const roots = []
async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let state
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe />{element}</>); await new Promise((r) => setTimeout(r, 0)) })
  return { state, root }
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect() {} }))
  commitFirebaseStudioRuntime({ tunings: {}, sfxTunings: {}, stageBossPreview: {}, decals: {}, propPlacements: {} }, { revision: 1 })
})
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  vi.restoreAllMocks()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

describe('Mini boss data (B10 male-a, B05 male-d)', () => {
  it('uses bodies and palette slots that are already baked into mini_zombies_kenney.glb (no rebake)', () => {
    // 2026-11-29 B11(Stage 7 학원 원장, levelmini 임시 몸 — male-d + 코드 상자 소품 lib/villageBossProps.js)이 끝에 붙었다.
    // 2026-12-05 B12(Stage 8 상인회장, threemini 단계 C — male-e + 코드 상자 소품 lib/marketBossProps.js)가 끝에 붙었다.
    expect(MINI_BOSS_TYPES).toEqual(['B10', 'B05', 'B11', 'B12'])
    expect(MINI_BOSS_VISUALS.B12.body).toBe('male-e')
    expect(MINI_BOSS_VISUALS.B10.body).toBe('male-a')
    expect(MINI_BOSS_VISUALS.B05.body).toBe('male-d')
    const slots = new Set()
    for (const v of Object.values(MINI_BOSS_VISUALS)) {
      expect(MINI_BODY_IDS).toContain(v.body)
      slots.add(v.skin); slots.add(v.eye)
      Object.values(v.recolor).forEach((s) => slots.add(s))
      Object.values(v.partRecolor).forEach((m) => Object.values(m).forEach((s) => slots.add(s)))
      v.splits.forEach((s) => { slots.add(s.then); slots.add(s.otherwise) })
    }
    // B11 소품은 코드 상자(lib/villageBossProps.js) — 같은 모양·같은 슬롯 규칙.
    const propsOf = (type) => MINI_BOSS_PROPS[type] ?? VILLAGE_BOSS_PROPS[type] ?? MARKET_BOSS_PROPS[type]
    for (const type of MINI_BOSS_TYPES) for (const p of [...propsOf(type).props, ...propsOf(type).stunProps]) slots.add(p.slot)
    for (const slot of slots) expect(MINI_PALETTE_SLOT_INDEX[slot], slot).toBeTypeOf('number')
  })

  // 2026-12-05 보스 특수기 업그레이드(Terry 승인)로 패턴 수치가 바뀌었다 — 이 표는 그 새 값을 못박는다(몸 모양 변경과 무관).
  // 2026-12-12 스4~8 난이도 재조정(Terry 승인): HP만 B10 base 1,563 → 965(실효 2,001), B05 4,050 → 2,150. 패턴·속도·접촉 값은 그대로.
  // B10 결재 라인(첫 도장 1,000ms, 도장 4개 870ms, 잉크 2,000ms, r 1.0u, 15%) · 결재판 휘두르기(20%).
  // B05 끝나지 않는 훈화(화살표 1,200ms, 고리 3,800ms, 최대 8u, 폭 0.8u, 14%) · 교가 제창 3절(쿨다운 7,000ms, 12%).
  it('keeps every gameplay value of both bosses (visual-only change)', () => {
    expect(STAGE5_BOSS_STATS.B10).toMatchObject({ hp: 965, speed: 0.5225, damage: 22, scale: 2.0, contactDist: 0.36 })
    const b10 = AUTHORED_ATTACK_BOSSES.B10
    expect(b10.patterns.map((p) => [p.id, p.windupMs, p.activeMs, p.recoveryMs, p.cooldownMs, p.rangeUnits, p.damage])).toEqual([
      ['b10_p1', 1000, 870, 2000, 5000, 1, 15], ['b10_p2', 1000, 250, 1000, 5000, 3.2, 20]])
    const b05 = EXPANSION_BOSSES.B05
    expect(b05).toMatchObject({ hp: 2150, speedUnitsPerSec: 0.5, contactDamage: 22, scale: 2.2, contactDistUnits: 0.4 })
    expect(b05.patterns.map((p) => [p.id, p.windupMs, p.activeMs, p.recoveryMs, p.cooldownMs, p.rangeUnits, p.widthUnits, p.damage])).toEqual([
      ['b05_p1', 1200, 3800, 1000, 9000, 8, 0.8, 14], ['b05_p2', 1400, 350, 1000, 7000, 7, 0.8, 12]])
  })

  it('maps the game anim phases onto the existing attack poses', () => {
    const b10 = getMiniBossVisual('B10'); const b05 = getMiniBossVisual('B05')
    expect(b10.poseFor('normal')).toBe(MINI_BOSS_POSES.B10.normal)
    expect(b10.poseFor('warn')).toBe(MINI_BOSS_POSES.B10.warn) // b10_p1 결재 도장
    expect(b10.poseFor('charge')).toBe(MINI_BOSS_POSES.B10.ledger) // b10_p2 출석부
    expect(b10.poseFor('stun')).toBe(MINI_BOSS_POSES.B10.stun) // 소집·격노 정지
    expect(b10.poseFor('retreat')).toBe(MINI_BOSS_POSES.B10.normal)
    expect(b05.poseFor('warn')).toBe(MINI_BOSS_POSES.B05.warn)
    expect(b05.poseFor('stun')).toBe(MINI_BOSS_POSES.B05.stun)
    // 도장은 warn에서 머리 위로(오른팔이 위로 돌아간다), 출석부는 charge에서 뒤로 젖힌다.
    expect(MINI_BOSS_POSES.B10.warn.armR[0]).toBeGreaterThan(2.5)
    expect(MINI_BOSS_POSES.B10.ledger.armL[0]).toBeGreaterThan(1)
  })

  it('B12 maps its two abacus fan patterns onto the abacus poses and keeps hooks for the later shutter/summon patterns', () => {
    const b12 = getMiniBossVisual('B12')
    const P = MINI_BOSS_POSES.B12
    expect(b12.poseFor('normal')).toBe(P.normal)
    expect(b12.poseFor('warn')).toBe(P.warn)
    expect(b12.poseFor('warn', 'b12_p1')).toBe(P.warn)
    expect(b12.poseFor('charge', 'b12_p2')).toBe(P.lean)
    expect(b12.poseFor('stun')).toBe(P.stun)
    expect(b12.poseFor('warn', 'b12_shutter')).toBe(P.shutterPull)
    expect(b12.poseFor('charge', 'b12_shutter')).toBe(P.shutterSlam)
    expect(b12.poseFor('warn', 'b12_summon')).toBe(P.summonCall)
    for (const id of EXPANSION_BOSSES.B12.patterns.map((p) => p.id)) expect(B12_PATTERN_POSES[id], id).toBeTruthy()
  })
})

describe('Mini boss geometry from the real GLB', () => {
  it.each(MINI_BOSS_TYPES)('%s builds 6 parts with merged props, single-cell triangles and outlines', (type) => {
    const built = buildMiniBoss(raw, type, createOutlineGeometry)
    expect(built.parts.map((p) => p.key)).toEqual(['legL', 'legR', 'torso', 'armL', 'armR', 'head'])
    for (const p of built.parts) {
      expect(p.outlineGeometry).toBeTruthy()
      const uv = p.geometry.attributes.uv
      for (let t = 0; t < uv.count; t += 3) {
        const k = miniPaletteKeyAt(uv.getX(t), uv.getY(t))
        expect(miniPaletteKeyAt(uv.getX(t + 1), uv.getY(t + 1))).toBe(k)
        expect(miniPaletteKeyAt(uv.getX(t + 2), uv.getY(t + 2))).toBe(k)
      }
      // 피부·눈·입: Kenney 원래 피부 칸과 눈·입 조각이 남지 않는다(SDF 얼굴이 그린다).
      const keys = new Set(); for (let i = 0; i < uv.count; i += 1) keys.add(miniPaletteKeyAt(uv.getX(i), uv.getY(i)))
      expect(keys.has('eye')).toBe(false)
      expect(keys.has('mouth')).toBe(false)
    }
    const head = built.parts.find((p) => p.key === 'head')
    const keys = new Set(); const uv = head.geometry.attributes.uv
    for (let i = 0; i < uv.count; i += 1) keys.add(miniPaletteKeyAt(uv.getX(i), uv.getY(i)))
    expect(keys.has(getMiniBossVisual(type).skin)).toBe(true)
    if (type === 'B05') expect(keys.has('white')).toBe(true) // 대머리 정수리 + 흰 옆머리
    expect(built.stunProps.length).toBeGreaterThan(0)
    expect(built.footY).toBeLessThan(0.02)
  })
})

describe('Mini boss mesh render', () => {
  // 2026-12-11 Terry "타이틀 교장 교감 좀비 눈이 너무 무섭다. 붉은 눈은 하지 마라" / "타이틀에서 눈도 흰색".
  // The title passes animPhase="charge" for the pose; calmFace keeps the everyday white-eyed face. Gameplay omits it.
  it.each(MINI_BOSS_TYPES)('%s: charge turns the face to warning eyes in game, calmFace keeps the white everyday eyes', async (type) => {
    const game = await mount(<MiniBossModel type={type} scene={gltf.scene} animPhase="charge" />)
    await act(async () => { for (let i = 0; i < 20; i += 1) game.state.advance(1000 + i * 50) })
    expect(game.state.scene.getObjectByName(`miniBoss${type}ProceduralFace`).material.uniforms.uWarn.value).toBeGreaterThan(0.9)
    const title = await mount(<MiniBossModel type={type} scene={gltf.scene} animPhase="charge" calmFace />)
    await act(async () => { for (let i = 0; i < 20; i += 1) title.state.advance(1000 + i * 50) })
    expect(title.state.scene.getObjectByName(`miniBoss${type}ProceduralFace`).material.uniforms.uWarn.value).toBe(0)
  })

  it.each(MINI_BOSS_TYPES)('%s renders toon parts, outlines, an SDF face and hides stun-only props until stun', async (type) => {
    const { state } = await mount(<MiniBossModel type={type} scene={gltf.scene} />)
    const root = state.scene.getObjectByName(`miniBoss${type}Root`)
    expect(root).toBeDefined()
    const meshes = []
    root.traverse((o) => { if (o.isMesh) meshes.push(o) })
    const outlines = meshes.filter((m) => m.userData.studioRenderOutline)
    const face = state.scene.getObjectByName(`miniBoss${type}ProceduralFace`)
    const surfaces = meshes.filter((m) => !m.userData.studioRenderOutline && m !== face)
    expect(surfaces.every((m) => m.material.isMeshToonMaterial)).toBe(true)
    // 종이 포즈 소품(outline: false — B11 전단지)만 외곽선이 없다(plan_v2 공통 규칙 8).
    const paperPoseProps = getMiniBossPoseProps(type).filter((p) => p.outline === false).length
    expect(outlines.length).toBe(surfaces.length - paperPoseProps)
    expect(face.material.isShaderMaterial).toBe(true)
    expect(face.material.fragmentShader).not.toMatch(/texture2D|sampler2D/)
    expect(face.material.uniforms.uWarn.value).toBe(0)
    // 몸 6파트 + 정지 소품. 보이는 그리기 호출 = 6×2 + 얼굴 1.
    const visibleSurfaces = surfaces.filter((m) => { let o = m; while (o) { if (!o.visible) return false; o = o.parent } return true })
    expect(visibleSurfaces).toHaveLength(6)
    const stunGroups = []
    root.traverse((o) => { if (o.name.startsWith(`miniBoss${type}Stun_`)) stunGroups.push(o) })
    expect(stunGroups.length).toBeGreaterThan(0)
    expect(stunGroups.every((g) => g.visible === false)).toBe(true)
    // 발바닥이 예전 모델 발바닥 높이에 온다(땅 접지 그대로).
    root.updateWorldMatrix(true, true)
    const box = new THREE.Box3()
    for (const m of visibleSurfaces) box.expandByObject(m, true)
    const legs = new THREE.Box3()
    for (const m of visibleSurfaces.filter((m) => /_leg[LR]$/.test(m.name))) legs.expandByObject(m, true)
    expect(legs.min.y).toBeCloseTo(getMiniBossVisual(type).legacyFootY, 2)
    // 들고 있는 소품(도장·마이크)이 땅 밑으로 들어가지 않는다.
    expect(box.min.y).toBeGreaterThan(getMiniBossVisual(type).legacyFootY - 0.02)
    // 키는 예전 보스와 같은 1.9~2.2(예전 메시 단위; EnemyVisual 그룹이 0.888/0.977을 곱한다).
    expect(box.max.y - box.min.y).toBeGreaterThan(1.8)
    expect(box.max.y - box.min.y).toBeLessThan(2.3)
  })

  it('shows the stun-only prop in the stun pose', async () => {
    const { state } = await mount(<MiniBossModel type="B10" scene={gltf.scene} animPhase="stun" />)
    const groups = []
    state.scene.traverse((o) => { if (o.name.startsWith('miniBossB10Stun_')) groups.push(o) })
    expect(groups.every((g) => g.visible)).toBe(true)
  })

  it('places the face plane on the Kenney eye pieces of both heads', () => {
    expect(MINI_BOSS_FACE_PLANE.width).toBeGreaterThan(0.5)
    expect(MINI_BOSS_FACE_PLANE.position[2]).toBeGreaterThan(0.17)
  })

  it('ZombieMesh keeps drawing the legacy model while the Mini GLB is not loaded (never blank)', async () => {
    const b10 = await mount(<ZombieMesh type="B10" />)
    expect(b10.state.scene.getObjectByName('b10ViceRoot')).toBeDefined()
    const b05 = await mount(<ZombieMesh type="B05" />)
    expect(b05.state.scene.getObjectByName('expansion-B05-rig')).toBeDefined()
  })
})

// Stage 6 B05 교가 제창(b05_p2) 타격 몸 연출(Terry 2026-11-22). Enemy.jsx의 공격 상태 ref를 그대로 읽는다(읽기 전용).
describe('B05 chant strike body motion', () => {
  const W = EXPANSION_BOSSES.B05.patterns[1].windupMs
  async function posedAt(elapsedMs, patternId = 'b05_p2', hits = undefined) {
    const attackStateRef = { current: { snapshot: { patternId, elapsedMs, windupMs: W, activeMs: 350, recoveryMs: 1000, phase: elapsedMs < W ? 'windup' : 'active', hits } } }
    const { state } = await mount(<MiniBossModel type="B05" scene={gltf.scene} animPhase={elapsedMs < W ? 'warn' : 'normal'} attackStateRef={attackStateRef} />)
    await act(async () => { state.advance(1000); state.advance(1016) })
    const root = state.scene.getObjectByName('miniBossB05Root')
    root.updateWorldMatrix(true, true)
    const legs = new THREE.Box3()
    root.traverse((m) => { if (m.isMesh && /_leg[LR]$/.test(m.name)) legs.expandByObject(m, true) })
    return { root, legs, torso: state.scene.getObjectByName('miniBossB05_torsoRig'), armL: state.scene.getObjectByName('miniBossB05_armLRig') }
  }
  const fit = getMiniBossVisual('B05').fit

  it('squashes and bows at the impact time, feet stay on the ground', async () => {
    const hit = await posedAt(W)
    expect(hit.root.scale.y).toBeCloseTo(fit * (1 + B05_CHANT_STRIKE.squashY), 6)
    expect(hit.root.scale.x).toBeCloseTo(fit * (1 + B05_CHANT_STRIKE.squashXZ), 6)
    expect(hit.torso.rotation.x).toBeGreaterThan(0.3)
    expect(hit.armL.rotation.x).toBeCloseTo(MINI_BOSS_POSES.B05.chantStrike.armL[0], 1)
    expect(hit.legs.min.y).toBeCloseTo(getMiniBossVisual('B05').legacyFootY, 2)
  })

  // 2026-12-13 리뷰(plan_v2 B05): 교가 3절 모두 다운비트 — 2절(2300ms)·3절(3200ms) 타격 순간에도 같은 정점 자세. hits는 규칙(applyCrossSequence)과 같은 모양.
  it('hits the downbeat on verses 2 and 3 too (2300 / 3200ms): squash, bow and strike arm at each verse impact', async () => {
    const chantRule = EXPANSION_BOSSES.B05.patterns[1]
    const hits = chantRule.verseAnglesDeg.map((_, k) => ({ index: k, telegraphAtMs: k * chantRule.verseIntervalMs, strikeAtMs: k * chantRule.verseIntervalMs + chantRule.windupMs, activeMs: chantRule.activeMs }))
    expect(hits.map((h) => h.strikeAtMs)).toEqual([1400, 2300, 3200])
    for (const at of [2300, 3200]) {
      const hit = await posedAt(at, 'b05_p2', hits)
      expect(hit.root.scale.y).toBeCloseTo(fit * (1 + B05_CHANT_STRIKE.squashY), 6)
      expect(hit.root.scale.x).toBeCloseTo(fit * (1 + B05_CHANT_STRIKE.squashXZ), 6)
      expect(hit.torso.rotation.x).toBeGreaterThan(0.3)
      expect(hit.armL.rotation.x).toBeCloseTo(MINI_BOSS_POSES.B05.chantStrike.armL[0], 1)
      expect(hit.legs.min.y).toBeCloseTo(getMiniBossVisual('B05').legacyFootY, 2)
      // 그 절 타격 직전엔 다시 준비 자세(늘이고 뒤로 젖힘).
      const ready = await posedAt(at - B05_CHANT_STRIKE.strikeLeadMs, 'b05_p2', hits)
      expect(ready.root.scale.y).toBeGreaterThan(fit)
      expect(ready.torso.rotation.x).toBeLessThan(-0.15)
    }
  })

  it('stretches and leans back just before the strike, feet stay on the ground', async () => {
    const ready = await posedAt(W - B05_CHANT_STRIKE.strikeLeadMs)
    expect(ready.root.scale.y).toBeGreaterThan(fit)
    expect(ready.torso.rotation.x).toBeLessThan(-0.15)
    expect(ready.legs.min.y).toBeCloseTo(getMiniBossVisual('B05').legacyFootY, 2)
  })

  it('leaves the ring attack (b05_p1) and previews without a snapshot untouched', async () => {
    const ring = await posedAt(W, 'b05_p1')
    expect(ring.root.scale.y).toBeCloseTo(fit, 9)
    const { state } = await mount(<MiniBossModel type="B05" scene={gltf.scene} />)
    await act(async () => { state.advance(1000) })
    expect(state.scene.getObjectByName('miniBossB05Root').scale.y).toBeCloseTo(fit, 9)
  })
})
