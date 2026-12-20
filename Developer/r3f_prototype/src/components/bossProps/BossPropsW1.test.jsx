// @vitest-environment jsdom
// 2026-12-13 보스 공격 소품 W1(B01 수학 · B02 복도) 고정(plan_v2). 타이밍은 판정 lib 값에서만, 크기 ≤ 판정, 외곽선 규칙, Math.random 없음, 풀 상한.
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
// jsdom에는 2D canvas가 없어 툰 그라데이션 텍스처를 못 만든다 — 툰/외곽선 재질만 평범한 것으로 바꾼다(BossSpecialVisuals.runtime.test와 같은 방식).
vi.mock('../../lib/toon.js', async (importOriginal) => {
  const actual = await importOriginal()
  const T = await import('three')
  return {
    ...actual,
    toonMat: () => new T.MeshBasicMaterial(),
    getCachedToonMat: () => new T.MeshBasicMaterial(),
    getCachedOutlineMat: () => new T.MeshBasicMaterial({ side: T.BackSide }),
  }
})
import {
  MATH_TEACHER_SWING_ARC_HALF_RAD, MATH_TEACHER_SWING_IMPACT_FLASH_MS, MATH_TEACHER_SWING_RADIUS, MATH_TEACHER_SWING_RECOVERY_MS,
  MATH_TEACHER_SWING_WINDUP_MS,
} from '../../lib/mathTeacherSpecial.js'
import { B01_COMPASS_DRAW_MS, B01_COMPASS_INNER_RADIUS, B01_COMPASS_OUTER_RADIUS } from '../../lib/b01CompassCircle.js'
import {
  ATTENDANCE_SLAM_COUNT, ATTENDANCE_SLAM_INTERVAL_MS, ATTENDANCE_SLAM_RADIUS, getAttendanceSlamImpactMs,
} from '../../lib/attendanceBookSlam.js'
import {
  B02_ROLL_CALL_IMPACT_FLASH_MS, B02_ROLL_CALL_MARK_COUNT, B02_ROLL_CALL_RADIUS, getB02RollCallDetonateMs, getB02RollCallMarkMs,
} from '../../lib/b02RollCall.js'
import { B02_BLOCKADE_ACTIVE_MS, B02_BLOCKADE_TELEGRAPH_MS } from '../../lib/b02CorridorBlockade.js'
import { inflateScale } from '../../lib/toon.js'
import {
  B01_BLADE_POINTS, B01_COMPASS_DUST_COUNT, B01_COMPASS_DUST_MS, B01_SWING_DRAW_MS, B01_SWING_MARK_END_MS, B01_SWING_SWEEP_START_MS,
  B01_SWIPE_INNER_RADIUS, B01_SWIPE_OUTER_RADIUS, B01WorldProps, getB01CompassDustSpot, getB01DrawScale, getB01SweepProgress,
  getB01SwingMs, getB01SwingYawOffset, getB01SwipeMarkState,
} from './B01Props.jsx'
import {
  B02_BOOK_DROP_HEIGHT, B02_BOOK_DROP_MS, B02_BOOK_SIZE, B02_PAPER_COUNT, B02_PAPER_MAX_SPREAD, B02_PAPER_MS, B02_PROP_OUTLINE,
  B02_SHADOW_RADII, B02_STAND_FOLD_MS, B02WorldProps, getB02BlockadePropState, getB02PaperBurst, getB02PaperFlight,
  getB02RollCallBookState,
} from './B02Props.jsx'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const b01Source = read('./B01Props.jsx')
const b02Source = read('./B02Props.jsx')
const zombieMesh = read('../ZombieMesh.jsx')
const A = MATH_TEACHER_SWING_ARC_HALF_RAD

describe('B01 set-square swing timing = rule timing', () => {
  it('draws the square in 150ms, holds +70° until 380ms, sweeps to −70° exactly at the 480ms hit', () => {
    expect(B01_SWING_DRAW_MS).toBe(150)
    expect(B01_SWING_SWEEP_START_MS).toBe(MATH_TEACHER_SWING_WINDUP_MS - 100)
    expect(getB01DrawScale(0)).toBe(0)
    expect(getB01DrawScale(150)).toBe(1)
    expect(getB01SwingYawOffset(0)).toBeCloseTo(A)
    expect(getB01SwingYawOffset(379)).toBeCloseTo(A)
    expect(getB01SwingYawOffset(430)).toBeLessThan(A)
    expect(getB01SwingYawOffset(430)).toBeGreaterThan(-A)
    expect(getB01SwingYawOffset(MATH_TEACHER_SWING_WINDUP_MS)).toBeCloseTo(-A)
    expect(getB01SweepProgress(B01_SWING_SWEEP_START_MS)).toBe(0)
    expect(getB01SweepProgress(MATH_TEACHER_SWING_WINDUP_MS)).toBe(1)
    // 자국이 사라진 뒤 회복 시간 끝에 정면(0)으로 돌아온다.
    expect(getB01SwingYawOffset(B01_SWING_MARK_END_MS)).toBeCloseTo(-A)
    expect(getB01SwingYawOffset(MATH_TEACHER_SWING_WINDUP_MS + MATH_TEACHER_SWING_RECOVERY_MS)).toBeCloseTo(0)
  })

  it('reads the same fan ref the damage uses: progress × 480 during the windup, 480 + impactAgeMs after', () => {
    expect(getB01SwingMs({ active: false, progress: 0.5, impactAgeMs: Infinity })).toBe(-1)
    expect(getB01SwingMs({ active: true, progress: 0.5, impactAgeMs: Infinity })).toBe(240)
    expect(getB01SwingMs({ active: true, progress: 1, impactAgeMs: 0 })).toBe(MATH_TEACHER_SWING_WINDUP_MS)
    expect(getB01SwingMs({ active: true, progress: 1, impactAgeMs: 100 })).toBe(580)
  })

  it('chalk swipe mark: nothing before 380ms, fully drawn at 480ms, gone 140ms after the hit', () => {
    expect(B01_SWING_MARK_END_MS).toBe(MATH_TEACHER_SWING_WINDUP_MS + MATH_TEACHER_SWING_IMPACT_FLASH_MS)
    const out = { visible: false, drawn: 0, opacity: 0 }
    expect(getB01SwipeMarkState(200, out).visible).toBe(false)
    expect(getB01SwipeMarkState(B01_SWING_SWEEP_START_MS, out).visible).toBe(false)
    const mid = getB01SwipeMarkState(430, out)
    expect(mid.visible).toBe(true)
    expect(mid.drawn).toBeGreaterThan(0)
    expect(mid.drawn).toBeLessThan(1)
    expect(getB01SwipeMarkState(MATH_TEACHER_SWING_WINDUP_MS, out).drawn).toBe(1)
    expect(getB01SwipeMarkState(B01_SWING_MARK_END_MS - 1, out).visible).toBe(true)
    expect(getB01SwipeMarkState(B01_SWING_MARK_END_MS, out).visible).toBe(false)
  })

  it('swipe mark ≤ hit radius 1.575 and leaves ≥ 70% of the red fan visible', () => {
    expect(B01_SWIPE_OUTER_RADIUS).toBe(MATH_TEACHER_SWING_RADIUS)
    for (const [x, y] of B01_BLADE_POINTS) expect(Math.hypot(x, y)).toBeLessThanOrEqual(MATH_TEACHER_SWING_RADIUS + 1e-9)
    const fanArea = A * MATH_TEACHER_SWING_RADIUS ** 2
    const bandArea = A * (B01_SWIPE_OUTER_RADIUS ** 2 - B01_SWIPE_INNER_RADIUS ** 2)
    const [p0, p1, p2] = B01_BLADE_POINTS
    const bladeArea = Math.abs((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1])) / 2
    expect((bandArea + bladeArea) / fanArea).toBeLessThanOrEqual(0.3)
  })

  it('compass chalk dust: 5 puffs in the ring band, only for 360ms after the circle closes (DRAW_MS)', () => {
    expect(B01_COMPASS_DUST_COUNT).toBeGreaterThanOrEqual(4)
    expect(B01_COMPASS_DUST_COUNT).toBeLessThanOrEqual(6)
    const spot = { angle: 0, radius: 0 }
    for (let cast = 0; cast < 40; cast += 1) {
      for (let i = 0; i < B01_COMPASS_DUST_COUNT; i += 1) {
        const r = getB01CompassDustSpot(cast, i, spot).radius
        expect(r).toBeGreaterThan(B01_COMPASS_INNER_RADIUS)
        expect(r).toBeLessThan(B01_COMPASS_OUTER_RADIUS)
      }
    }
  })
})

describe('B02 prop timing = rule timing', () => {
  it('slam papers: burst at each impact ms, gone before the next slam, spread inside the slam circle', () => {
    const out = { slamIndex: -1, ageMs: -1 }
    expect(getB02PaperBurst(getAttendanceSlamImpactMs(0) - 1, out).ageMs).toBe(-1)
    for (let k = 0; k < ATTENDANCE_SLAM_COUNT; k += 1) {
      const at = getAttendanceSlamImpactMs(k)
      expect(getB02PaperBurst(at, out)).toEqual({ slamIndex: k, ageMs: 0 })
      expect(getB02PaperBurst(at + B02_PAPER_MS, out).ageMs).toBe(-1)
    }
    expect(B02_PAPER_MS).toBeLessThan(ATTENDANCE_SLAM_INTERVAL_MS)
    expect(B02_PAPER_COUNT).toBe(6)
    expect(B02_PAPER_MAX_SPREAD).toBeLessThanOrEqual(ATTENDANCE_SLAM_RADIUS)
    const f = { angle: 0, dist: 0, spin: 0 }
    for (let seed = 0; seed < 30; seed += 1) for (let i = 0; i < B02_PAPER_COUNT; i += 1) {
      expect(getB02PaperFlight(seed, i, f).dist).toBeLessThanOrEqual(B02_PAPER_MAX_SPREAD)
    }
  })

  it('roll-call book: shadow only until 150ms before the hit, then falls and lands exactly at the detonate ms', () => {
    const st = { shadow: false, shadowScale: 0, book: false, bookY: 0, fall: 0 }
    for (let i = 0; i < B02_ROLL_CALL_MARK_COUNT; i += 1) {
      const mark = getB02RollCallMarkMs(i)
      const hit = getB02RollCallDetonateMs(i)
      expect(getB02RollCallBookState(mark - 1, i, st).shadow).toBe(false)
      getB02RollCallBookState(mark, i, st)
      expect([st.shadow, st.book]).toEqual([true, false])
      getB02RollCallBookState(hit - B02_BOOK_DROP_MS - 1, i, st)
      expect([st.shadow, st.book]).toEqual([true, false])
      getB02RollCallBookState(hit - B02_BOOK_DROP_MS, i, st)
      expect(st.book).toBe(true)
      expect(st.bookY).toBeCloseTo(B02_BOOK_DROP_HEIGHT)
      getB02RollCallBookState(hit, i, st)
      expect([st.shadow, st.book, st.bookY]).toEqual([false, true, 0])
      expect(getB02RollCallBookState(hit + B02_ROLL_CALL_IMPACT_FLASH_MS, i, st).book).toBe(false)
    }
    expect(B02_BOOK_DROP_MS).toBe(150)
  })

  it('book and shadow footprints (outline included) fit inside the 0.9 hit circle', () => {
    const os = inflateScale(B02_PROP_OUTLINE)
    expect(Math.hypot(B02_BOOK_SIZE.width * os, B02_BOOK_SIZE.depth * os)).toBeLessThanOrEqual(B02_ROLL_CALL_RADIUS * 2)
    expect(B02_BOOK_SIZE.width).toBeLessThanOrEqual(1.8)
    expect(B02_BOOK_SIZE.depth).toBeLessThanOrEqual(1.3)
    expect(Math.max(B02_SHADOW_RADII.x, B02_SHADOW_RADII.z)).toBeLessThan(B02_ROLL_CALL_RADIUS)
  })

  it('blockade stands stand through the 1200ms telegraph, the tape is taut from the active start, then fold in 240ms', () => {
    const out = { visible: false, standScale: 0, droop: 0 }
    expect(getB02BlockadePropState('idle', 0, out).visible).toBe(false)
    getB02BlockadePropState('telegraph', 0, out)
    expect(out.visible).toBe(true)
    expect(out.droop).toBeGreaterThan(0)
    getB02BlockadePropState('telegraph', B02_BLOCKADE_TELEGRAPH_MS - 1, out)
    expect(out.standScale).toBe(1)
    expect(out.droop).toBeGreaterThan(0)
    getB02BlockadePropState('active', 0, out)
    expect([out.visible, out.standScale, out.droop]).toEqual([true, 1, 0])
    expect(getB02BlockadePropState('active', B02_BLOCKADE_ACTIVE_MS - 1, out).droop).toBe(0)
    getB02BlockadePropState('stun', B02_STAND_FOLD_MS / 2, out)
    expect(out.visible).toBe(true)
    expect(out.standScale).toBeLessThan(1)
    expect(getB02BlockadePropState('stun', B02_STAND_FOLD_MS, out).visible).toBe(false)
  })
})

describe('W1 source rules', () => {
  const frameBodies = (src) => {
    const bodies = []
    let at = src.indexOf('useFrame(')
    while (at >= 0) {
      const end = src.indexOf('\n  })\n', at)
      bodies.push(src.slice(at, end))
      at = src.indexOf('useFrame(', end)
    }
    return bodies
  }

  it('no Math.random, no 3D text, no colliders', () => {
    for (const src of [b01Source, b02Source]) {
      expect(src).not.toMatch(/Math\.random\s*\(/)
      expect(src).not.toMatch(/<Text\b|TextGeometry|troika|drei/)
      expect(src).not.toMatch(/Collider|RigidBody|registerStageObject|SightObstacle/)
    }
  })

  it('no allocations inside useFrame (no new / object or array literals)', () => {
    for (const src of [b01Source, b02Source]) {
      const bodies = frameBodies(src)
      expect(bodies.length).toBeGreaterThan(0)
      for (const body of bodies) {
        expect(body).not.toMatch(/\bnew\s/)
        expect(body).not.toMatch(/=\s*\{|=\s*\[|\(\s*\{/)
      }
    }
  })

  it('outline 1.08 only on solid objects; chalk swipe, dust, papers, tape and shadow have none', () => {
    expect(B02_PROP_OUTLINE).toBe(1.08)
    expect(b01Source).not.toMatch(/getCachedOutlineMat|getSharedOutlineMat|inflateScale/)
    expect(b02Source.match(/inflateScale\(/g)).toHaveLength(1)
    // B01 손 삼각자(기존 Studio 파트) 막대 외곽선 1.06 → 1.08.
    const square = zombieMesh.slice(zombieMesh.indexOf('function B01MathSetSquare'), zombieMesh.indexOf('// 2026-12-13 보스 공격 소품(손) 자리'))
    expect(square).toContain('outlineScale={1.08}')
    expect(square).not.toContain('outlineScale={1.06}')
  })

  it('ZombieMesh: swing reads the damage fan ref, spear pose only for the gameplay boss (title/Studio unchanged)', () => {
    expect(zombieMesh).toContain('if (pt.mathSetSquare) pt.mathSetSquare.visible = specialActive')
    expect(zombieMesh).toContain("const b01SpearCharge = type === 'B01' && heldPropsOn && animPhase === 'charge'")
    expect(zombieMesh).toContain('bossPropRefs.mathSwingFanRef?.current')
    expect(zombieMesh).toContain('getB01SwingYawOffset(swingMs)')
    expect(zombieMesh).toContain("bossPropRefs.chargeStateRef?.current === 'charge' ? bossPropRefs.chargeStateElapsedRef?.current")
    // 몸통(판정 방향)은 돌리지 않는다 — 휘두르기 분기는 armR만 yaw를 받는다.
    const branch = zombieMesh.slice(zombieMesh.indexOf('if (specialActive) {'), zombieMesh.indexOf('// B02 출석부 내려찍기: 두 팔을'))
    expect(branch).not.toMatch(/pt\.body\.rotation\.y|groupRef/)
  })
})

// ── 실제 R3F 호스트 오브젝트 + 프레임 콜백(GPU 없음) ──────────────────────────
extend(THREE)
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
  return state
}
async function frame(state) {
  await act(async () => { for (const { ref } of [...state.internal.subscribers]) ref.current(state, 1 / 60) })
}
const shown = (o) => { let v = !!o; for (let p = o; p && v; p = p.parent) v = p.visible; return v }
const count = (state, name, onlyVisible = false) => {
  let n = 0
  state.scene.traverse((o) => { if (o.name === name && (!onlyVisible || shown(o))) n += 1 })
  return n
}
afterEach(async () => { for (const r of roots.splice(0)) await act(async () => r.unmount()) })

const flagged = (state, root) => {
  const node = state.scene.getObjectByName(root)
  let meshes = 0
  node.traverse((o) => {
    if (!o.isMesh) return
    meshes += 1
    expect(o.userData).toMatchObject({ studioNonTunable: true, studioNonFocusable: true })
  })
  return meshes
}

describe('B01WorldProps runtime', () => {
  it('swipe mark follows the fan ref (yaw, drawRange from the +70° side), dust appears when the compass circle closes', async () => {
    const refs = {
      mathSwingFanRef: { current: { active: false, x: 2, z: -1, yaw: 0.5, progress: 0, impactAgeMs: Infinity } },
      compassRef: { current: { active: false, x: 0, z: 0, startAngle: 0, elapsedMs: 0, lastStartAgeMs: -Infinity } },
    }
    const state = await mount(<B01WorldProps refs={refs} />)
    expect(flagged(state, 'B01 공격 소품')).toBe(2 + B01_COMPASS_DUST_COUNT)
    expect(count(state, 'b01-compass-dust-puff')).toBe(B01_COMPASS_DUST_COUNT)
    await frame(state)
    const swipe = state.scene.getObjectByName('b01-swipe-mark')
    expect(swipe.visible).toBe(false)
    const fan = refs.mathSwingFanRef.current
    fan.active = true
    fan.progress = 300 / MATH_TEACHER_SWING_WINDUP_MS
    await frame(state)
    expect(swipe.visible).toBe(false)
    fan.progress = 440 / MATH_TEACHER_SWING_WINDUP_MS
    await frame(state)
    expect(swipe.visible).toBe(true)
    expect(swipe.position.x).toBe(2)
    expect(swipe.rotation.y).toBeCloseTo(0.5 - Math.PI / 2)
    const band = state.scene.getObjectByName('b01-swipe-band')
    const total = band.geometry.index.count
    expect(band.geometry.drawRange.start + band.geometry.drawRange.count).toBe(total)
    expect(band.geometry.drawRange.count).toBeLessThan(total)
    fan.progress = 1
    fan.impactAgeMs = 0
    await frame(state)
    expect(band.geometry.drawRange.start).toBe(0)
    expect(state.scene.getObjectByName('b01-swipe-blade').rotation.z).toBeCloseTo(-A)
    fan.impactAgeMs = MATH_TEACHER_SWING_IMPACT_FLASH_MS
    await frame(state)
    expect(swipe.visible).toBe(false)

    const c = refs.compassRef.current
    c.active = true
    c.lastStartAgeMs = 1000
    c.elapsedMs = B01_COMPASS_DRAW_MS - 1
    await frame(state)
    expect(count(state, 'b01-compass-dust-puff', true)).toBe(0)
    c.elapsedMs = B01_COMPASS_DRAW_MS + 10
    await frame(state)
    expect(count(state, 'b01-compass-dust-puff', true)).toBe(B01_COMPASS_DUST_COUNT)
    c.elapsedMs = B01_COMPASS_DRAW_MS + B01_COMPASS_DUST_MS
    await frame(state)
    expect(count(state, 'b01-compass-dust-puff', true)).toBe(0)
  })
})

describe('B02WorldProps runtime', () => {
  const makeRefs = () => ({
    attendanceSlamRef: { current: { active: false, x: 1, z: 3, elapsedMs: 0, slamsDone: 0 } },
    rollCallRef: { current: { active: false, elapsedMs: 0, marked: 0, detonated: 0, marks: [{ x: -1, z: 0 }, { x: 0, z: 2 }, { x: 1, z: 4 }] } },
    b02BlockadeRef: { current: { phase: 'idle', elapsedMs: 0, lineZs: [] } },
  })

  it('fixed pools: 6 papers, 3 books, 2 blockade lines; outline only on solid parts; every mesh studio-flagged', async () => {
    const state = await mount(<B02WorldProps refs={makeRefs()} bounds={{ halfX: 7.5, halfZ: 19.2 }} />)
    flagged(state, 'B02 공격 소품')
    expect(count(state, 'b02-slam-paper')).toBe(B02_PAPER_COUNT)
    expect(count(state, 'b02-roll-call-book')).toBe(B02_ROLL_CALL_MARK_COUNT)
    expect(count(state, 'b02-blockade-props')).toBe(2)
    const outlined = new Set()
    state.scene.traverse((o) => { if (o.name.endsWith('-outline')) outlined.add(o.name) })
    expect([...outlined].sort()).toEqual([
      'b02BlockadeStandBase-outline', 'b02BlockadeStandBoard-outline', 'b02BlockadeStandPost-outline', 'b02RollCallBookCover-outline',
    ])
    const outline = state.scene.getObjectByName('b02RollCallBookCover-outline')
    expect(outline.scale.x).toBeCloseTo(inflateScale(1.08))
  })

  it('papers burst at the slam impact; book falls only in the last 150ms; stands sit at the corridor walls', async () => {
    const refs = makeRefs()
    const state = await mount(<B02WorldProps refs={refs} bounds={{ halfX: 7.5, halfZ: 19.2 }} />)
    const slam = refs.attendanceSlamRef.current
    slam.active = true
    slam.elapsedMs = getAttendanceSlamImpactMs(0) - 1
    await frame(state)
    expect(count(state, 'b02-slam-paper', true)).toBe(0)
    slam.elapsedMs = getAttendanceSlamImpactMs(0) + 100
    await frame(state)
    expect(count(state, 'b02-slam-paper', true)).toBe(B02_PAPER_COUNT)
    expect(state.scene.getObjectByName('b02-slam-papers').position.z).toBe(3)

    const r = refs.rollCallRef.current
    r.active = true
    r.marked = 1
    r.elapsedMs = getB02RollCallDetonateMs(0) - B02_BOOK_DROP_MS - 1
    await frame(state)
    expect(count(state, 'b02-roll-call-book-shadow', true)).toBe(1)
    expect(count(state, 'b02-roll-call-book', true)).toBe(0)
    r.elapsedMs = getB02RollCallDetonateMs(0)
    await frame(state)
    const book = state.scene.getObjectsByProperty('name', 'b02-roll-call-book').find(shown)
    expect(book.position.toArray()).toEqual([-1, 0, 0])
    expect(count(state, 'b02-roll-call-book-shadow', true)).toBe(0)

    const b = refs.b02BlockadeRef
    b.current = { phase: 'telegraph', elapsedMs: 600, lineZs: [-3, 3] }
    await frame(state)
    expect(count(state, 'b02-blockade-props', true)).toBe(2)
    const line = state.scene.getObjectsByProperty('name', 'b02-blockade-props')[0]
    expect(line.position.z).toBe(-3)
    const posts = []
    line.traverse((o) => { if (o.name === 'b02BlockadeStandPost') posts.push(o.parent.position.x) })
    posts.sort((p, q) => p - q)
    expect(posts).toHaveLength(2)
    expect(posts[0]).toBeCloseTo(-7.15)
    expect(posts[1]).toBeCloseTo(7.15)
    b.current = { phase: 'active', elapsedMs: 0, lineZs: [-3, 3] }
    await frame(state)
    line.traverse((o) => { if (o.name === 'b02-blockade-tape') expect(o.parent.rotation.z).toBeCloseTo(0) })
    b.current = { phase: 'stun', elapsedMs: B02_STAND_FOLD_MS, lineZs: [-3, 3] }
    await frame(state)
    expect(count(state, 'b02-blockade-props', true)).toBe(0)
  })
})

// 공통 규칙 10: 보스 등장 전(스테이지 진입 예열)과 모든 공격 1회 후 프로그램 수가 같다(DEV 미리보기 실측: 공격 6종 모두 +0).
// 여기서는 그 실측을 받치는 구조만 고정한다 — 스텁이 소품과 같은 재질 생성 함수를 쓰고, 그 보스가 나오는 스테이지(데이터)에서만 숨긴 채 붙는다.
describe('BossPropShaderPrewarm W1 stubs (rule 10)', () => {
  const keyFlags = (m) => ({ type: m.type, transparent: m.transparent, depthWrite: m.depthWrite, toneMapped: m.toneMapped, side: m.side, vertexColors: m.vertexColors })
  const basicFlags = { type: 'MeshBasicMaterial', transparent: true, depthWrite: false, toneMapped: false, side: THREE.FrontSide, vertexColors: false }
  it('stage1/stage2 mount hidden B01/B02 basic stubs + feather stub whose key flags match swipeMat/shadowMat and the telegraph feather; stages without that boss do not', async () => {
    const { default: BossPropShaderPrewarm } = await import('./BossPropShaderPrewarm.jsx')
    await import('../../lib/telegraphStyle.js') // 번짐 등록을 가진 모듈(게임에서는 GameCanvas 청크가 불러 둔다 — StagePrewarmCoverage 도달성 검사)
    for (const [stageId, stubName] of [['stage1', 'b01-swipe-prewarm'], ['stage2', 'b02-book-shadow-prewarm']]) {
      const state = await mount(<BossPropShaderPrewarm stageId={stageId} />)
      const root = state.scene.getObjectByName('boss-prop-shader-prewarm')
      expect(root.visible).toBe(false)
      const basic = state.scene.getObjectByName(stubName).children[0]
      const feather = state.scene.getObjectByName('telegraph-feather-prewarm')
      expect(shown(basic)).toBe(false)
      expect(keyFlags(basic.material)).toEqual(basicFlags)
      expect(keyFlags(feather.material)).toEqual({ type: 'MeshBasicMaterial', transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, vertexColors: true })
      expect(feather.geometry.getAttribute('color').itemSize).toBe(4)
    }
    for (const stageId of ['stage3', 'stage4', undefined]) {
      const state = await mount(<BossPropShaderPrewarm stageId={stageId} />)
      expect(state.scene.getObjectByName('b01-swipe-prewarm')).toBeUndefined()
      expect(state.scene.getObjectByName('b02-book-shadow-prewarm')).toBeUndefined()
    }
  })
  it('the props they stand in for use the same material factory as the stub', async () => {
    const { createB01SwipeMaterial } = await import('./B01Props.jsx')
    const { createB02BookShadowMaterial } = await import('./B02Props.jsx')
    expect(b01Source).toMatch(/swipeMat = useMemo\(\(\) => createB01SwipeMaterial\(\), \[\]\)/)
    expect(b02Source).toMatch(/shadowMat = useMemo\(\(\) => createB02BookShadowMaterial\(\), \[\]\)/)
    expect(b01Source).toMatch(/registerPrewarm\(\{ key: 'b01-swipe', when: \{ bosses: \['B01'\] \}, create: \(\) => createMaterialStubs\('b01-swipe-prewarm', \[createB01SwipeMaterial\]\)/)
    expect(b02Source).toMatch(/registerPrewarm\(\{ key: 'b02-book-shadow', when: \{ bosses: \['B02'\] \}, create: \(\) => createMaterialStubs\('b02-book-shadow-prewarm', \[createB02BookShadowMaterial\]\)/)
    const swipe = createB01SwipeMaterial()
    const shadow = createB02BookShadowMaterial()
    expect(keyFlags(swipe)).toEqual(basicFlags)
    expect(keyFlags(shadow)).toEqual(basicFlags)
    expect([swipe.opacity, shadow.color.getHex(), shadow.opacity]).toEqual([0.95, 0x101014, 0.3])
  })
})
