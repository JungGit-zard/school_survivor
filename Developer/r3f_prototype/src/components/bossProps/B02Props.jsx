// B02 복도 담임(S2) 공격 소품 — plan_v2 W1.
//
// 읽는 ref(props.refs, bossPropRefs.js): attendanceSlamRef { active, x, z, elapsedMs, slamsDone } · rollCallRef { active, elapsedMs, marks, marked, detonated } ·
//   b02BlockadeRef { phase, elapsedMs, lineZs } · chargeStateRef · chargeStateElapsedRef · groupRef.
// 월드 소품 props: refs, blockade(Enemy의 b02BlockadeVisual { phase, lineZs, ... }), bounds({ halfX, halfZ }), stageId.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · 마운트 때 생성 · 콘·표지판은 어떤 collider/sight 목록에도 넣지 않는다.
//
// 시간축은 전부 판정 lib 값(별도 타이머 없음, 일시정지·레벨업 때 같이 멈춘다):
//   내려찍기 종이 6장 — 착지 시각 getAttendanceSlamImpactMs(k)(720/1160/1600ms)에 slam 중심에서 튄다, 380ms(< 간격 440ms) 뒤 사라짐. 외곽선 없음.
//   지각생 호명 출석부 — 원이 찍힌 뒤(getB02RollCallMarkMs) 원 안에 그림자만, 터지기 150ms 전(getB02RollCallDetonateMs − 150)부터 떨어져
//     터지는 시각에 착지, 번쩍임 160ms(B02_ROLL_CALL_IMPACT_FLASH_MS) 동안 놓였다가 사라짐. 바닥 면적(외곽선 포함) 대각 ≤ 원 지름 1.8.
//   봉쇄선 — 복도 양 벽 끝에만 표지판 스탠드. 예고(B02_BLOCKADE_TELEGRAPH_MS 1200) 동안 서 있고 줄은 처져 있다가 1200ms(활성 시작)에 팽팽,
//     활성(1500) 끝(stun 시작)에 240ms 동안 접혀 사라짐. 바닥 청록 채움은 Enemy.jsx 그대로.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getCachedOutlineMat, getCachedToonMat, inflateScale } from '../../lib/toon.js'
import { createMaterialStubs, registerPrewarm } from '../../lib/runtimePrewarm.js'
import {
  ATTENDANCE_SLAM_COUNT, ATTENDANCE_SLAM_INTERVAL_MS, ATTENDANCE_SLAM_RADIUS, getAttendanceSlamImpactMs,
} from '../../lib/attendanceBookSlam.js'
import {
  B02_ROLL_CALL_IMPACT_FLASH_MS, B02_ROLL_CALL_MARK_COUNT, B02_ROLL_CALL_RADIUS, getB02RollCallDetonateMs, getB02RollCallMarkMs,
} from '../../lib/b02RollCall.js'
import { B02_BLOCKADE_LINE_COUNT, B02_BLOCKADE_TELEGRAPH_MS } from '../../lib/b02CorridorBlockade.js'
import { hash01 } from './B01Props.jsx'

// ── 수치(테스트가 판정 값과 함께 고정한다) ─────────────────────────────────
export const B02_PROP_OUTLINE = 1.08
export const B02_PAPER_COUNT = 6
export const B02_PAPER_MS = 380
export const B02_PAPER_MAX_SPREAD = 0.85
export const B02_BOOK_DROP_MS = 150
export const B02_BOOK_DROP_HEIGHT = 2.6
export const B02_BOOK_SIZE = Object.freeze({ width: 1.2, depth: 0.86 })
export const B02_SHADOW_RADII = Object.freeze({ x: 0.55, z: 0.4 })
export const B02_STAND_RISE_MS = 150
export const B02_STAND_FOLD_MS = 240
export const B02_STAND_WALL_INSET = 0.35
export const B02_TAPE_Y = 0.55
export const B02_TAPE_MAX_DROOP = 0.5

const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))

/** 내려찍기 종이: 가장 최근 착지 뒤 경과(ms)와 그 착지 번호 → out. 없으면 ageMs = -1. */
export function getB02PaperBurst(elapsedMs, out = { slamIndex: -1, ageMs: -1 }) {
  out.slamIndex = -1
  out.ageMs = -1
  for (let k = ATTENDANCE_SLAM_COUNT - 1; k >= 0; k -= 1) {
    const at = getAttendanceSlamImpactMs(k)
    if (elapsedMs >= at) {
      if (elapsedMs - at < B02_PAPER_MS) { out.slamIndex = k; out.ageMs = elapsedMs - at }
      break
    }
  }
  return out
}

/** 종이 i의 바닥 방향 각·비행 거리(≤ B02_PAPER_MAX_SPREAD). */
export function getB02PaperFlight(seed, i, out = { angle: 0, dist: 0, spin: 0 }) {
  out.angle = (i / B02_PAPER_COUNT) * Math.PI * 2 + (hash01(seed, i) - 0.5) * 0.8
  out.dist = 0.45 + hash01(seed, i + 11) * (B02_PAPER_MAX_SPREAD - 0.45)
  out.spin = 4 + hash01(seed, i + 23) * 6
  return out
}

/** 호명 원 i: 그림자 → 출석부 낙하 → 착지 상태 → out. bookY: 바닥 위 높이(0 = 착지). */
export function getB02RollCallBookState(elapsedMs, i, out = { shadow: false, shadowScale: 0, book: false, bookY: 0, fall: 0 }) {
  const markAt = getB02RollCallMarkMs(i)
  const detonateAt = getB02RollCallDetonateMs(i)
  const dropAt = detonateAt - B02_BOOK_DROP_MS
  out.shadow = elapsedMs >= markAt && elapsedMs < detonateAt
  out.shadowScale = out.shadow ? 0.45 + 0.55 * Math.min(1, (elapsedMs - markAt) / (detonateAt - markAt)) : 0
  out.book = elapsedMs >= dropAt && elapsedMs < detonateAt + B02_ROLL_CALL_IMPACT_FLASH_MS
  const u = out.book ? Math.min(1, (elapsedMs - dropAt) / B02_BOOK_DROP_MS) : 0
  out.fall = u
  out.bookY = out.book ? B02_BOOK_DROP_HEIGHT * (1 - u * u) : 0
  return out
}

/** 봉쇄선 스탠드 표시 → out { visible, standScale(y 배율), droop(가운데 처짐 높이) }. */
export function getB02BlockadePropState(phase, elapsedMs, out = { visible: false, standScale: 0, droop: 0 }) {
  if (phase === 'telegraph') {
    const k = Math.min(1, Math.max(0, elapsedMs) / B02_BLOCKADE_TELEGRAPH_MS)
    out.visible = true
    out.standScale = Math.max(0.001, smooth(elapsedMs / B02_STAND_RISE_MS))
    out.droop = B02_TAPE_MAX_DROOP * (1 - k) * (1 - k)
  } else if (phase === 'active') {
    out.visible = true
    out.standScale = 1
    out.droop = 0
  } else if (phase === 'stun' && elapsedMs < B02_STAND_FOLD_MS) {
    out.visible = true
    out.standScale = Math.max(0.001, 1 - smooth(elapsedMs / B02_STAND_FOLD_MS))
    out.droop = 0
  } else {
    out.visible = false
    out.standScale = 0
    out.droop = 0
  }
  return out
}

const FLAT = [-Math.PI / 2, 0, 0]
const PROP_UD = Object.freeze({ studioNonTunable: true, studioNonFocusable: true })
const ud = () => ({ ...PROP_UD })
const PAGE = 0xf3ead2
const COVER = 0x2f5a46
const SPINE = 0x1f3b2f
const RULE_LINE = 0x8fa6bd
const RED = 0xd8382e
const INK = 0x1d1d22
const STAND_BASE = 0x3a3f47
const STAND_POST = 0xf2c230
const BOARD = 0xf7f3e6

// 단단한 물체: 툰 + 검은 외곽선 1.08(BossSpecialVisuals ToonProp과 같은 방식).
function SolidProp({ geometry, color, emissive = 0.08, name, ...props }) {
  const os = inflateScale(B02_PROP_OUTLINE)
  return (
    <group name={name} {...props}>
      <mesh name={`${name}-outline`} geometry={geometry} material={getCachedOutlineMat()} scale={[os, os, os]} renderOrder={3} userData={ud()} />
      <mesh geometry={geometry} material={getCachedToonMat(color, emissive)} renderOrder={4} userData={ud()} />
    </group>
  )
}

// 외곽선 없는 툰 디테일(줄·체크·그림문자·종이).
function Detail({ geometry, color, emissive = 0.1, ...props }) {
  return <mesh geometry={geometry} material={getCachedToonMat(color, emissive)} renderOrder={5} userData={ud()} {...props} />
}

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)
function boxAt(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d)
  _q.setFromEuler(_e.set(rx, ry, rz))
  g.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s))
  return g
}
function merged(parts) {
  const g = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return g
}

function buildGeometries(halfX) {
  const standX = Math.max(0.5, halfX - B02_STAND_WALL_INSET)
  const W = B02_BOOK_SIZE.width
  const D = B02_BOOK_SIZE.depth
  const pageW = W / 2 - 0.04
  const stripes = []
  const checks = []
  for (let n = 0; n < 5; n += 1) {
    const z = -0.28 + n * 0.14
    stripes.push(boxAt(pageW - 0.12, 0.012, 0.022, -(W / 4), 0.104, z))
    stripes.push(boxAt(pageW - 0.12, 0.012, 0.022, W / 4, 0.104, z))
  }
  for (const z of [-0.21, 0.07]) {
    checks.push(boxAt(0.1, 0.014, 0.034, W / 4 - 0.1, 0.112, z + 0.02, 0, -0.8, 0))
    checks.push(boxAt(0.2, 0.014, 0.034, W / 4 + 0.0, 0.112, z - 0.02, 0, 0.9, 0))
  }
  const tapeLen = standX
  const tapeStripes = []
  for (let x = 0.25; x < tapeLen - 0.1; x += 0.5) tapeStripes.push(boxAt(0.14, 0.104, 0.034, x, 0, 0))
  return {
    standX,
    paper: new THREE.BoxGeometry(0.18, 0.012, 0.24),
    cover: new THREE.BoxGeometry(W, 0.05, D),
    page: new THREE.BoxGeometry(pageW, 0.05, D - 0.06),
    spine: new THREE.BoxGeometry(0.06, 0.07, D - 0.02),
    stripes: merged(stripes),
    checks: merged(checks),
    shadow: new THREE.CircleGeometry(1, 24),
    base: new THREE.BoxGeometry(0.42, 0.06, 0.3),
    post: new THREE.BoxGeometry(0.07, 1.02, 0.07),
    board: new THREE.BoxGeometry(0.56, 0.56, 0.04),
    rim: merged([
      boxAt(0.56, 0.05, 0.012, 0, 0.255, 0.024), boxAt(0.56, 0.05, 0.012, 0, -0.255, 0.024),
      boxAt(0.05, 0.56, 0.012, -0.255, 0, 0.024), boxAt(0.05, 0.56, 0.012, 0.255, 0, 0.024),
    ]),
    // 달리는 사람(그림문자, 글자 아님).
    runner: merged([
      boxAt(0.09, 0.09, 0.012, 0.05, 0.15, 0.026),
      boxAt(0.07, 0.17, 0.012, 0, 0.03, 0.026, 0, 0, -0.35),
      boxAt(0.05, 0.14, 0.012, 0.08, 0.05, 0.026, 0, 0, -1.2),
      boxAt(0.05, 0.14, 0.012, -0.07, 0.03, 0.026, 0, 0, 0.9),
      boxAt(0.05, 0.17, 0.012, 0.06, -0.12, 0.026, 0, 0, -0.6),
      boxAt(0.05, 0.17, 0.012, -0.07, -0.11, 0.026, 0, 0, 0.7),
    ]),
    cross: merged([
      boxAt(0.5, 0.055, 0.012, 0, 0, 0.034, 0, 0, Math.PI / 4),
      boxAt(0.5, 0.055, 0.012, 0, 0, 0.036, 0, 0, -Math.PI / 4),
    ]),
    tape: new THREE.BoxGeometry(tapeLen, 0.1, 0.03).translate(tapeLen / 2, 0, 0),
    tapeStripes: merged(tapeStripes),
  }
}

/** 월드 소품(종이 조각·떨어지는 출석부·봉쇄선 표지판 스탠드와 줄). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다. */
export function B02WorldProps({ refs, bounds }) {
  const halfX = bounds?.halfX ?? 7.5
  const geo = useMemo(() => buildGeometries(halfX), [halfX])
  const shadowMat = useMemo(() => createB02BookShadowMaterial(), [])
  useEffect(() => () => { for (const k of Object.keys(geo)) geo[k]?.dispose?.() }, [geo])
  useEffect(() => () => shadowMat.dispose(), [shadowMat])

  const paperGroup = useRef(null)
  const papers = useRef([])
  const books = useRef([])
  const lines = useRef([])
  const cast = useRef({ slamActive: false, slam: 0, rollActive: false, roll: 0 }).current
  const scratch = useRef({
    burst: { slamIndex: -1, ageMs: -1 },
    flight: { angle: 0, dist: 0, spin: 0 },
    book: { shadow: false, shadowScale: 0, book: false, bookY: 0, fall: 0 },
    stand: { visible: false, standScale: 0, droop: 0 },
  }).current

  useFrame(() => {
    // ── 출석부 내려찍기 종이 조각 ──
    const slam = refs?.attendanceSlamRef?.current
    const slamActive = !!slam?.active
    if (slamActive && !cast.slamActive) cast.slam += 1
    cast.slamActive = slamActive
    const pg = paperGroup.current
    if (pg) {
      const burst = slamActive ? getB02PaperBurst(slam.elapsedMs, scratch.burst) : null
      pg.visible = !!burst && burst.ageMs >= 0
      if (pg.visible) {
        pg.position.set(slam.x, 0, slam.z)
        const u = burst.ageMs / B02_PAPER_MS
        const out = 1 - (1 - u) * (1 - u)
        const seed = cast.slam * 4 + burst.slamIndex
        for (let i = 0; i < B02_PAPER_COUNT; i += 1) {
          const m = papers.current[i]
          if (!m) continue
          const f = getB02PaperFlight(seed, i, scratch.flight)
          m.position.set(Math.cos(f.angle) * f.dist * out, 0.08 + 0.7 * 4 * u * (1 - u), Math.sin(f.angle) * f.dist * out)
          m.rotation.set(f.spin * u, f.angle, f.spin * 0.6 * u)
        }
      }
    }
    // ── 지각생 호명: 그림자 → 출석부 낙하 ──
    const r = refs?.rollCallRef?.current
    const rollActive = !!r?.active
    if (rollActive && !cast.rollActive) cast.roll += 1
    cast.rollActive = rollActive
    for (let i = 0; i < B02_ROLL_CALL_MARK_COUNT; i += 1) {
      const slot = books.current[i]
      if (!slot?.shadow || !slot.book) continue
      const st = rollActive && i < (r.marked ?? 0) ? getB02RollCallBookState(r.elapsedMs, i, scratch.book) : null
      slot.shadow.visible = !!st?.shadow
      slot.book.visible = !!st?.book
      if (!st) continue
      const mark = r.marks[i]
      const yaw = (hash01(cast.roll, i) - 0.5) * 0.8
      if (st.shadow) {
        slot.shadow.position.set(mark.x, 0.052, mark.z)
        slot.shadow.rotation.z = yaw
        slot.shadow.scale.set(B02_SHADOW_RADII.x * st.shadowScale, B02_SHADOW_RADII.z * st.shadowScale, 1)
      }
      if (st.book) {
        slot.book.position.set(mark.x, st.bookY, mark.z)
        slot.book.rotation.set(0.35 * (1 - st.fall), yaw, 0)
      }
    }
    // ── 복도 봉쇄선 스탠드와 줄 ──
    const b = refs?.b02BlockadeRef?.current
    const stand = getB02BlockadePropState(b?.phase, b?.elapsedMs ?? 0, scratch.stand)
    const lineZs = b?.lineZs
    const alpha = Math.asin(Math.min(1, stand.droop / geo.standX))
    for (let j = 0; j < B02_BLOCKADE_LINE_COUNT; j += 1) {
      const slot = lines.current[j]
      if (!slot?.group) continue
      const z = lineZs?.[j]
      slot.group.visible = stand.visible && Number.isFinite(z)
      if (!slot.group.visible) continue
      slot.group.position.z = z
      slot.group.scale.y = stand.standScale
      if (slot.tapeL) slot.tapeL.rotation.z = -alpha
      if (slot.tapeR) slot.tapeR.rotation.z = -alpha
    }
  })

  const standAt = (x) => (
    <group position={[x, 0, 0]}>
      <SolidProp name="b02BlockadeStandBase" geometry={geo.base} color={STAND_BASE} position={[0, 0.03, 0]} />
      <SolidProp name="b02BlockadeStandPost" geometry={geo.post} color={STAND_POST} position={[0, 0.57, 0]} />
      <group position={[0, 1.3, 0]} rotation={[-0.35, 0, 0]}>
        <SolidProp name="b02BlockadeStandBoard" geometry={geo.board} color={BOARD} />
        <Detail name="b02-blockade-sign-rim" geometry={geo.rim} color={RED} />
        <Detail name="b02-blockade-sign-runner" geometry={geo.runner} color={INK} emissive={0.04} />
        <Detail name="b02-blockade-sign-cross" geometry={geo.cross} color={RED} emissive={0.14} />
      </group>
    </group>
  )
  const tapeHalf = (ref, x, mirror) => (
    <group ref={ref} position={[x, B02_TAPE_Y, 0]} rotation={[0, mirror ? Math.PI : 0, 0]}>
      <Detail name="b02-blockade-tape" geometry={geo.tape} color={STAND_POST} emissive={0.14} />
      <Detail name="b02-blockade-tape-stripes" geometry={geo.tapeStripes} color={INK} emissive={0.04} />
    </group>
  )

  return (
    <group name="B02 공격 소품">
      <group ref={paperGroup} name="b02-slam-papers" visible={false}>
        {Array.from({ length: B02_PAPER_COUNT }, (_, i) => (
          <mesh key={i} ref={(m) => { papers.current[i] = m }} name="b02-slam-paper" geometry={geo.paper} material={getCachedToonMat(PAGE, 0.12)} renderOrder={5} userData={ud()} />
        ))}
      </group>
      {Array.from({ length: B02_ROLL_CALL_MARK_COUNT }, (_, i) => {
        const slot = books.current[i] ?? (books.current[i] = {})
        return (
          <group key={i} name="b02-roll-call-book-slot">
            <mesh ref={(m) => { slot.shadow = m }} name="b02-roll-call-book-shadow" geometry={geo.shadow} material={shadowMat} rotation={FLAT} renderOrder={11} visible={false} userData={ud()} />
            <group ref={(g) => { slot.book = g }} name="b02-roll-call-book" visible={false}>
              <SolidProp name="b02RollCallBookCover" geometry={geo.cover} color={COVER} position={[0, 0.025, 0]} />
              <Detail name="b02-roll-call-book-page" geometry={geo.page} color={PAGE} emissive={0.14} position={[-(B02_BOOK_SIZE.width / 4), 0.07, 0]} />
              <Detail name="b02-roll-call-book-page" geometry={geo.page} color={PAGE} emissive={0.14} position={[B02_BOOK_SIZE.width / 4, 0.07, 0]} />
              <Detail name="b02-roll-call-book-spine" geometry={geo.spine} color={SPINE} position={[0, 0.06, 0]} />
              <Detail name="b02-roll-call-book-lines" geometry={geo.stripes} color={RULE_LINE} emissive={0.06} />
              <Detail name="b02-roll-call-book-checks" geometry={geo.checks} color={RED} emissive={0.16} />
            </group>
          </group>
        )
      })}
      {Array.from({ length: B02_BLOCKADE_LINE_COUNT }, (_, j) => {
        const slot = lines.current[j] ?? (lines.current[j] = {})
        return (
          <group key={j} ref={(g) => { slot.group = g }} name="b02-blockade-props" visible={false}>
            {standAt(-geo.standX)}
            {standAt(geo.standX)}
            {tapeHalf((g) => { slot.tapeL = g }, -geo.standX, false)}
            {tapeHalf((g) => { slot.tapeR = g }, geo.standX, true)}
          </group>
        )
      })}
    </group>
  )
}

/** 손 소품 자리. ZombieMesh B02 armR(b02ArmRRig)의 마지막 자식(출석부 리그 뒤). B02는 손 소품 추가가 없다(기존 출석부 그대로). */
export function B02HeldProps() {
  return null
}

/** 떨어지는 출석부 그림자 재질(텔레그래프 바닥 표시와 같은 MeshBasic 플래그). */
export function createB02BookShadowMaterial() {
  return new THREE.MeshBasicMaterial({ color: 0x101014, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false })
}
// 진입 예열(lib/runtimePrewarm.js): B02가 나오는 스테이지면 같은 재질 스텁을 진입 때 붙인다.
registerPrewarm({ key: 'b02-book-shadow', when: { bosses: ['B02'] }, create: () => createMaterialStubs('b02-book-shadow-prewarm', [createB02BookShadowMaterial]), source: 'components/bossProps/B02Props.jsx' })
